import crypto from 'node:crypto';
import {ensureConnection} from './sync-connection.mjs';
import {enqueueAccountRead} from './account-read-queue.mjs';

export function matchesTransfer(data,publicKey,pcName){
 if(data?.public_key)return String(data.public_key).replace(/-----[A-Z ]+-----/g,'').replace(/\s/g,'')===publicKey;
 return data?.pc_name===pcName;
}
export function validateTransferUrl(value){
 const url=new URL(value);
 if(url.protocol!=='https:'||url.username||url.password||url.port&&url.port!=='443'||!['zaloapp.com','zadn.vn','zalo.me'].some(domain=>url.hostname===domain||url.hostname.endsWith('.'+domain)))throw Error('Địa chỉ tải gói ZDB không thuộc dịch vụ Zalo được phép.');
 return url;
}
export async function boundedBytes(stream,limit){
 const reader=stream.getReader(),chunks=[];let size=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error('Gói dữ liệu vượt giới hạn dung lượng.');chunks.push(Buffer.from(value));}return Buffer.concat(chunks,size);}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export class ZdbDownloadError extends Error{
 constructor(message,{code,status=null,attempts,refreshRequired=false}={}){super(message);this.name='ZdbDownloadError';Object.assign(this,{code,status,attempts,refreshRequired});}
}
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const retryStatuses=new Set([404,408,425,429,500,502,503,504]);
function transferExpired(url){
 const value=url.searchParams.get('exp');if(!/^\d{10}(?:\d{3})?$/.test(value||''))return false;
 return Number(value)*(value.length===10?1000:1)<=Date.now();
}
function downloadError(status,attempts,expired=false){
 const refreshRequired=status===404||status===410||expired;
 const code=status===410||expired?'ZDB_TRANSFER_EXPIRED':status===404?'ZDB_TRANSFER_NOT_FOUND':status?'ZDB_TRANSFER_HTTP':'ZDB_TRANSFER_NETWORK';
 const message=refreshRequired?`Gói ZDB ${status===404&&!expired?'chưa xuất hiện hoặc đã bị xóa':'đã hết hạn'} trên máy chủ (HTTP ${status}); cần tạo yêu cầu đồng bộ điện thoại mới.`:status?`Không tải được gói ZDB (HTTP ${status}) sau ${attempts} lần thử.`:`Mất kết nối khi tải gói ZDB sau ${attempts} lần thử; có thể thử lại gói hiện tại.`;
 return new ZdbDownloadError(message,{code,status,attempts,refreshRequired});
}
export async function downloadTransfer(value,{limit=256*1024*1024,context,retryDelays=[1500,3000,6000,12000],sleep=pause,onProgress=()=>{},onTrace=()=>{}}={}){
 // A syncmsg_info control can arrive before the uploaded object is readable.
 // Retry the identical signed URL; changing its host, path or query invalidates it.
 const original=validateTransferUrl(value),delays=retryDelays.slice(0,6).map(ms=>Math.max(0,Math.min(30000,Number(ms)||0)));
 for(let attempt=0;attempt<=delays.length;attempt++){
  let url=new URL(original),status=null,response;
  try{
   for(let redirects=0;;redirects++){
    url=validateTransferUrl(url);
    const headers={Accept:'*/*',Referer:'https://chat.zalo.me/',Origin:'https://chat.zalo.me'};
    if(context){headers['User-Agent']=context.userAgent||'';if(context.cookie?.getCookieString)headers.Cookie=await context.cookie.getCookieString(['transfersync.zaloapp.com','trans-bin.zaloapp.com'].includes(url.hostname)?'https://chat.zalo.me/':url.href);
     Object.assign(headers,{'Cache-Control':'no-store, must-revalidate',Pragma:'no-cache','Accept-Encoding':'gzip, deflate, br','Accept-Language':'en-US',Expires:'0','Sec-Fetch-Dest':'empty','Sec-Fetch-Mode':'no-cors','Sec-Fetch-Site':'none'});}
    // Preserve the account's configured transport/proxy, while checking redirects here.
    const request=context?.options?.polyfill||globalThis.fetch;
    try{response=await request(url,{method:'GET',headers,redirect:'manual',signal:AbortSignal.timeout(90000),...(context?.options?.agent?{agent:context.options.agent}:{})});}
    catch{throw downloadError(null,attempt+1);}
    status=response.status;
    if(![301,302,303,307,308].includes(status))break;
    const next=response.headers.get('location');await response.body?.cancel();
    if(!next)throw Error('Gói ZDB chuyển hướng không hợp lệ.');
    if(redirects>=3)throw Error('Gói ZDB chuyển hướng quá nhiều lần.');
    url=validateTransferUrl(new URL(next,url));
   }
   if(response.ok){
    if(Number(response.headers.get('content-length'))>limit){await response.body?.cancel();throw Error('Gói ZDB quá lớn.');}
    if(!response.body)throw Error('Gói ZDB trả về không có dữ liệu.');
    let bytes;
    try{bytes=await boundedBytes(response.body,limit);}
    catch(error){if(error instanceof TypeError||['AbortError','TimeoutError'].includes(error?.name))throw downloadError(null,attempt+1);throw error;}
    onTrace({kind:'download',attempt:attempt+1,status,hostname:url.hostname,at:new Date().toISOString()});return bytes;
   }
   await response.body?.cancel();throw downloadError(status,attempt+1,[403,404].includes(status)&&transferExpired(url));
  }catch(error){
   if(!(error instanceof ZdbDownloadError))throw error;
   const canRetry=attempt<delays.length&&(error.code==='ZDB_TRANSFER_NETWORK'||retryStatuses.has(status))&&error.code!=='ZDB_TRANSFER_EXPIRED';
   let retryInMs=canRetry?delays[attempt]:null;
   const retryAfter=response?.headers.get('retry-after');
   if(canRetry&&retryAfter){const seconds=/^\d+$/.test(retryAfter)?Number(retryAfter)*1000:Date.parse(retryAfter)-Date.now();if(Number.isFinite(seconds))retryInMs=Math.max(retryInMs,Math.min(30000,Math.max(0,seconds)));}
   onTrace({kind:'download',attempt:attempt+1,status,hostname:url.hostname,...(canRetry?{retryInMs}:{}),code:error.code,at:new Date().toISOString()});
   if(!canRetry)throw error;
   onProgress('downloading',`Máy chủ Zalo ${status===404?'chưa cung cấp gói ZDB':status?`trả HTTP ${status}`:'tạm mất kết nối'}; tự tải lại lần ${attempt+2}/${delays.length+1} sau ${Math.ceil(retryInMs/1000)} giây.`);
   await sleep(retryInMs);
  }
 }
}

function setupRequest(api){
 if(api.zdbTransferRequestV1)return;
 api.custom('zdbTransferRequestV1',async({ctx,utils,props})=>{
  const endpoint=props.cancel?'/api/message/cancel_pull_mobile_msg':'/api/message/pull_mobile_msg';
  const base=api.zpwServiceMap.file?.[0];if(!base)throw Error('Phiên không có dịch vụ đồng bộ file.');
  const params={pc_name:props.pcName,public_key:props.publicKey,imei:ctx.imei,...(!props.cancel?{from_seq_id:0,is_retry:0,min_seq_id:0,temp_key:''}:{})};
  const url=utils.makeURL(base+endpoint,{params:utils.encodeAES(JSON.stringify(params)),nretry:0});
  return utils.resolve(await utils.request(url,{method:'GET'}));
 });
}

export async function resolveMobileIds(api,{gids=[],fids=[]}={}){
 if(!api.zdbMobileIdsV1)api.custom('zdbMobileIdsV1',async({utils,props})=>{
  const number=value=>{const n=Number(value);if(!/^[1-9]\d*$/.test(String(value))||!Number.isSafeInteger(n))throw Error('ID nội bộ điện thoại không hợp lệ; không làm tròn ID.');return n;};
  const payload={gids:props.gids.map(number),fids:props.fids.map(number)};
  const url=utils.makeURL(api.zpwServiceMap.profile[0]+'/api/znoise',{params:utils.encodeAES(JSON.stringify(payload))});
  return utils.resolve(await utils.request(url,{method:'GET'}));
 });
 const result={gids:{},fids:{}};
 for(const kind of ['gids','fids']){const ids=kind==='gids'?gids:fids;
  for(let i=0;i<ids.length;i+=40){const chunk=ids.slice(i,i+40),response=await enqueueAccountRead(api.getContext().uid,()=>api.zdbMobileIdsV1({gids:kind==='gids'?chunk:[],fids:kind==='fids'?chunk:[]}));
   if(!Array.isArray(response?.[kind]))throw Error('Zalo không trả bảng ánh xạ ID điện thoại.');
   chunk.forEach((id,index)=>{const value=response[kind][index];if(typeof value==='string'&&/^g?[1-9]\d*$/.test(value))result[kind][id]=value.replace(/^g/,'');});
  }
 }return result;
}

// Adapt the legacy sync controls without changing SDK files or replacing its WebSocket.
export async function requestZdbSnapshot(api,{onProgress=()=>{},onTrace=()=>{},confirmTimeout=300000,transferTimeout=300000}={}){
 await ensureConnection(api.listener,{onReconnect:()=>onProgress('reconnecting','Đang kết nối lại Zalo để gửi yêu cầu đồng bộ ZDB.')});setupRequest(api);
 const {decodeEventData}=await import(new URL('./utils.js',import.meta.resolve('zca-js')));
 const {publicKey,privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'der'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
 const publicKeyBase64=publicKey.toString('base64'),pcName='ZaloTool-'+crypto.randomBytes(4).toString('hex');
 const listener=api.listener,socket=listener.ws;if(!socket?.on)throw Error('SDK chưa cung cấp kết nối cho ZDB.');
 let timer,settled=false;
 let resolve,reject;const result=new Promise((yes,no)=>{resolve=yes;reject=no;});result.catch(()=>{});
 const finish=(error,data)=>{if(settled)return;settled=true;clearTimeout(timer);error?reject(error):resolve(data);};
 const arm=(ms,message)=>{clearTimeout(timer);timer=setTimeout(()=>finish(Error(message)),ms);};
 const closed=()=>finish(Error('Kết nối bị ngắt trong lúc đồng bộ ZDB; chưa ghi nhận thành công.'));
 const packet=async bytes=>{try{
  if(!Buffer.isBuffer(bytes)||bytes.length<5||bytes[0]!==1||bytes.readUInt16LE(1)!==601)return;
  const decoded=(await decodeEventData(JSON.parse(bytes.subarray(4).toString()),listener.cipherKey))?.data;
  for(const control of decoded?.controls||[]){const content=control.content;
   if(!['syncmsgmb','transfer_msg','transfer_sync2'].includes(content?.act_type))continue;
   const data=typeof content.data==='string'?JSON.parse(content.data):content.data;
   onTrace({act:content.act,kind:content.act_type,fields:Object.keys(data||{}).slice(0,25),matched:matchesTransfer(data,publicKeyBase64,pcName),at:new Date().toISOString()});
   if(content.act_type==='transfer_sync2')continue;
   if(!matchesTransfer(data,publicKeyBase64,pcName))continue;
   if(content.act==='user_confirm'){onProgress('syncing','Điện thoại đã xác nhận; đang chờ gói dữ liệu ZDB.');arm(transferTimeout,'Điện thoại chưa gửi xong gói ZDB trong thời gian chờ.');}
   if(content.act==='transfer_error')finish(Error(`Zalo từ chối đồng bộ ZDB (mã ${Number(data.error_code??data.status)||'không rõ'}).`));
   if(content.act==='syncmsg_info'){validateTransferUrl(data.url);if(!data.encrypted_key)throw Error('Gói ZDB thiếu khóa mã hóa.');finish(null,{info:data,privateKey});}
  }
 }catch{finish(Error('Không đọc được gói điều khiển đồng bộ ZDB.'));}};
 socket.on('message',packet);socket.on('close',closed);
 arm(confirmTimeout,'Chưa nhận được xác nhận đồng bộ ZDB từ điện thoại.');
 try{onProgress('waiting_confirm','Mở Zalo trên điện thoại, xác nhận đồng bộ cho thiết bị ZaloTool.');await api.zdbTransferRequestV1({pcName,publicKey:publicKeyBase64});return await result;}
 finally{clearTimeout(timer);socket.off('message',packet);socket.off('close',closed);}
}
