import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';import {EventEmitter} from 'node:events';import initSqlJs from 'sql.js';
import {decryptZdbKey,decryptZdb,parseZdbToc,unpackZdb,verifyZdbDownload} from './zdb-codec.mjs';
import {inspectZdbEntries,parseZdbJson,decodeBinNet} from './zdb-inspect.mjs';
import {validateTransferUrl,boundedBytes,requestZdbSnapshot,downloadTransfer,resolveMobileIds,ZdbDownloadError} from './zdb-transfer.mjs';
import {pacedAccountApi} from './account-read-queue.mjs';
import {trackConnection} from './sync-connection.mjs';
test('ZDB decrypts with the key of its own RSA request, across 64KB chunks and optional prefix',()=>{
 const {privateKey,publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});const raw=crypto.randomBytes(32);
 const encrypted=crypto.publicEncrypt({key:publicKey,padding:crypto.constants.RSA_PKCS1_PADDING},raw).toString('base64');
 const key=decryptZdbKey(privateKey,encrypted);assert.equal(key.toString(),raw.toString('hex').toUpperCase().slice(0,32));
 const plain=Buffer.alloc(65536+32);plain.write('ZDB4.0');const chunks=[];
 for(let start=0;start<plain.length;start+=65536){const cipher=crypto.createCipheriv('aes-256-cbc',key,Buffer.alloc(16));cipher.setAutoPadding(false);chunks.push(Buffer.concat([cipher.update(plain.subarray(start,start+65536)),cipher.final()]));}
 for(const prefix of [Buffer.alloc(0),Buffer.alloc(4)])assert.deepEqual(decryptZdb(Buffer.concat([prefix,...chunks]),key),plain);
 assert.throws(()=>decryptZdb(Buffer.concat(chunks),Buffer.alloc(32)),/Không giải mã/);
});
test('ZDB rejects truncated, traversal and oversized archives and signed URLs outside Zalo',async()=>{
 assert.throws(()=>verifyZdbDownload(Buffer.from('test'),{file_size:5}),/kích thước/);assert.throws(()=>verifyZdbDownload(Buffer.from('test'),{checksum_code:'0'.repeat(32)}),/Checksum/);
 const make=(name,size)=>{const n=Buffer.from(name),header=Buffer.alloc(22);header.write('ZDB4.0');header.writeUInt32BE(1,14);header.writeUInt32BE(n.length,18);const length=Buffer.alloc(4);length.writeUInt32BE(size);return Buffer.concat([header,n,length]);};
 assert.equal(parseZdbToc(make('4_a_b.db',10)).total,10);
 assert.throws(()=>parseZdbToc(make('../outside.db',10)));assert.throws(()=>parseZdbToc(make('a.db',600*1024*1024)));
 assert.throws(()=>parseZdbToc(make('a.db',10).subarray(0,22)));
 for(const url of ['http://transfersync.zaloapp.com/a','https://zaloapp.com.evil.test/a','https://127.0.0.1/a','https://user:pw@zadn.vn/a'])assert.throws(()=>validateTransferUrl(url));
 assert.equal(validateTransferUrl('https://transfersync.zaloapp.com/a').hostname,'transfersync.zaloapp.com');
 await assert.rejects(()=>boundedBytes(new Blob(['too big']).stream(),2),/giới hạn/);
});
test('SQLite inspection isolates the target group, preserves long numeric JSON UIDs and never imports counts, blobs or message IDs',async()=>{
 const SQL=await initSqlJs(),db=new SQL.Database();db.run('CREATE TABLE messages (payload TEXT, binNet BLOB)');
 const uid='8780300047720658810';
 db.run('INSERT INTO messages VALUES (?,?)',[`{"msgType":"chat.reaction","idTo":"777","uidFrom":${uid},"content":{"rType":5,"rMsg":[{"gMsgID":"999"}]}}`,new Uint8Array([1,2,3])]);
 db.run('INSERT INTO messages VALUES (?,NULL)',['{"msgId":"1234","reactionCount":5}']);
 db.run('INSERT INTO messages VALUES (?,NULL)',['{"msgType":"chat.reaction","idTo":"888","uidFrom":"9999","content":{"rType":5}}']);
 const bytes=Buffer.from(db.export());db.close();
 const result=await inspectZdbEntries([{name:'4_self_group.db',data:bytes},{name:'4_self_other.db',data:bytes}],{grid:'777',accountUid:'111',resolveGroups:async()=>({group:'777',other:'888'})});
 assert.equal(result.report.targetFiles,1);assert.equal(result.report.unparsedBlobValues,1);assert.deepEqual(result.members.map(row=>row.uid),[uid]);assert.equal(result.report.reactorUids,1);assert.equal(parseZdbJson(`{"uid":${uid}}`).uid,uid);
});
test('legacy controls correlate to our request key and always clean up their socket observers',async()=>{
 const listener=new EventEmitter(),socket=new EventEmitter();socket.readyState=1;listener.ws=socket;listener.cipherKey='fixture-key';trackConnection(listener);listener.emit('cipher_key',listener.cipherKey);
 const api={listener,zpwServiceMap:{file:['https://file.zalo.me']},custom(name,callback){this[name]=async props=>{
  const emit=(publicKey)=>{const header=Buffer.from([1,89,2,0]);const control={content:{act_type:'syncmsgmb',act:'syncmsg_info',data:{public_key:publicKey,url:'https://transfersync.zaloapp.com/a',encrypted_key:'test'}}};
   socket.emit('message',Buffer.concat([header,Buffer.from(JSON.stringify({encrypt:0,data:JSON.stringify({data:{controls:[control]}})}))]));};
  emit('another-session');setTimeout(()=>emit(props.publicKey),5);return {};};}};
 const result=await requestZdbSnapshot(api,{confirmTimeout:1000});assert.equal(result.info.encrypted_key,'test');assert.equal(socket.listenerCount('message'),0);assert.equal(socket.listenerCount('close'),0);
});
test('XZ wasm unpacks an actual stream according to the ZDB file table',async()=>{
 const name=Buffer.from('4_a_b.db'),header=Buffer.alloc(22),size=Buffer.alloc(4);header.write('ZDB4.0');header.writeUInt32BE(1,14);header.writeUInt32BE(name.length,18);size.writeUInt32BE(17);
 const xz=Buffer.from('/Td6WFoAAATm1rRGAgAhARYAAAB0L+WjAQAQU1FMaXRlIGZvcm1hdCAzAAAAAAAAmYvUBzea+J0AASkRMgpwDh+2830BAAAAAARZWg==','base64');
 const entries=await unpackZdb(Buffer.concat([header,name,size,xz,Buffer.alloc(137,0xa5)]));assert.equal(entries[0].data.length,17);assert.equal(entries[0].data.subarray(0,15).toString(),'SQLite format 3');
});
test('mobile ChatContent SenderId is resolved explicitly; valid BinNet structure is not an invented reactor list',async()=>{
 const json=Buffer.from('{"extraDataRaw":""}'),header=Buffer.alloc(8);header.writeUInt32BE(17);header.writeUInt32BE(json.length,4);const bin=Buffer.concat([header,json]);
 assert.equal(decodeBinNet(bin)[0].tag,17);assert.equal(decodeBinNet(bin.subarray(1)),null);
 const SQL=await initSqlJs(),db=new SQL.Database();db.run('CREATE TABLE ChatContent (SenderId INTEGER, MsgType INTEGER, BinNet BLOB)');db.run('INSERT INTO ChatContent VALUES (123,0,?)',[bin]);const bytes=Buffer.from(db.export());db.close();
 const result=await inspectZdbEntries([{name:'456.db',data:bytes}],{grid:'777',accountUid:'111',resolveGroups:async()=>({'456':'777'}),resolveSenders:async()=>({'123':'8780300047720658810'})});
 assert.equal(result.report.targetFiles,1);assert.equal(result.report.senderUids,1);assert.equal(result.report.reactorUids,0);assert.deepEqual(result.report.binNetJsonKeys,['extraDataRaw']);assert.equal(result.members[0].uid,'8780300047720658810');
});
test('mobile mapping works through non-configurable SDK custom methods and never rounds long IDs',async()=>{
 let payload;const api={getContext:()=>({uid:'zdb-test'}),zpwServiceMap:{profile:['https://profile.zalo.me']},custom(name,callback){Object.defineProperty(this,name,{value:props=>callback({props,utils:{makeURL:()=>'',encodeAES:text=>{payload=JSON.parse(text);return 'encrypted';},request:async()=>({gids:payload.gids.map(()=>'g777'),fids:payload.fids.map(()=>'8780300047720658810')}),resolve:async result=>result}})});}};
 const proxy=pacedAccountApi(api,'zdb-test');const result=await resolveMobileIds(proxy,{gids:['123'],fids:['456']});assert.equal(result.gids['123'],'777');assert.equal(result.fids['456'],'8780300047720658810');await assert.rejects(()=>resolveMobileIds(proxy,{gids:['8780300047720658810']}),/không làm tròn/);
});
test('ZDB download uses session headers for the transfer service and rejects untrusted redirects',async t=>{
 const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});let headers;const requested=[];
 globalThis.fetch=async(url,options)=>{headers=options.headers;requested.push(url.hostname);return new Response('fixture');};
 const data=await downloadTransfer('https://trans-bin.zaloapp.com/download/test',{context:{userAgent:'fixture-agent',cookie:{getCookieString:async origin=>origin==='https://chat.zalo.me/'?'fixture-cookie':''}}});
 assert.equal(data.toString(),'fixture');assert.equal(headers.Cookie,'fixture-cookie');assert.equal(headers['User-Agent'],'fixture-agent');
 globalThis.fetch=async()=>new Response(null,{status:302,headers:{location:'https://evil.test/file'}});
 await assert.rejects(()=>downloadTransfer('https://trans-bin.zaloapp.com/download/test'),/không thuộc/);
});
test('ZDB waits for a newly announced snapshot after 404 without changing its signed URL',async()=>{
 const requested=[],waits=[],traces=[],progress=[];let calls=0;
 const url='https://trans-bin.zaloapp.com/download/v2/fixture?key=opaque%2Bkey&sig=opaque%2Fsig&exp=9999999999';
 const context={options:{polyfill:async value=>{requested.push(value.href);return ++calls<3?new Response(null,{status:404}):new Response('snapshot');}}};
 const bytes=await downloadTransfer(url,{context,retryDelays:[5,10],sleep:async ms=>waits.push(ms),onTrace:event=>traces.push(event),onProgress:(...args)=>progress.push(args)});
 assert.equal(bytes.toString(),'snapshot');assert.deepEqual(requested,[url,url,url]);assert.deepEqual(waits,[5,10]);assert.equal(progress.length,2);
 assert.deepEqual(traces.map(event=>event.status),[404,404,200]);assert.equal(JSON.stringify(traces).includes('opaque'),false);
});
test('ZDB exhausted 404 and expired 410 tell the caller when a new phone snapshot is needed',async()=>{
 let calls=0;const context={options:{polyfill:async()=>{calls++;return new Response(null,{status:404});}}};
 await assert.rejects(()=>downloadTransfer('https://trans-bin.zaloapp.com/download/fixture',{context,retryDelays:[0,0],sleep:async()=>{}}),error=>{
  assert.ok(error instanceof ZdbDownloadError);assert.equal(error.code,'ZDB_TRANSFER_NOT_FOUND');assert.equal(error.status,404);assert.equal(error.attempts,3);assert.equal(error.refreshRequired,true);return true;
 });assert.equal(calls,3);calls=0;
 context.options.polyfill=async()=>{calls++;return new Response(null,{status:410});};
 await assert.rejects(()=>downloadTransfer('https://trans-bin.zaloapp.com/download/fixture',{context,sleep:async()=>{}}),error=>error.code==='ZDB_TRANSFER_EXPIRED'&&error.attempts===1&&error.refreshRequired);assert.equal(calls,1);
 context.options.polyfill=async()=>new Response(null,{status:403});
 await assert.rejects(()=>downloadTransfer('https://trans-bin.zaloapp.com/download/fixture?exp=1000000000',{context}),error=>error.code==='ZDB_TRANSFER_EXPIRED'&&error.status===403);
});
test('ZDB uses the account transport, bounds Retry-After, and retries network loss without exposing errors',async()=>{
 const waits=[],agent={fixture:true};let calls=0;
 const context={userAgent:'fixture-agent',options:{agent,polyfill:async(url,options)=>{
  assert.equal(options.agent,agent);assert.equal(options.redirect,'manual');assert.equal(options.method,'GET');
  if(++calls===1)throw Error('https://secret.example/signed-url-and-cookie');
  return calls===2?new Response(null,{status:429,headers:{'retry-after':'999'}}):new Response('snapshot');
 }}};
 assert.equal((await downloadTransfer('https://trans-bin.zaloapp.com/fixture',{context,retryDelays:[0,5],sleep:async ms=>waits.push(ms)})).toString(),'snapshot');
 assert.deepEqual(waits,[0,30000]);
 context.options.polyfill=async()=>{throw Error('private-fetch-details');};
 await assert.rejects(()=>downloadTransfer('https://trans-bin.zaloapp.com/fixture',{context,retryDelays:[]}),error=>error.code==='ZDB_TRANSFER_NETWORK'&&!error.message.includes('private-fetch-details'));
});
test('ZDB retries redirects from the original URL and never retries unauthorized responses',async()=>{
 const hosts=[];let fileCalls=0;
 const context={options:{polyfill:async url=>{
  hosts.push(url.hostname);return url.hostname==='trans-bin.zaloapp.com'?new Response(null,{status:302,headers:{location:'https://transfersync.zaloapp.com/fixture'}}):++fileCalls===1?new Response(null,{status:503}):new Response('snapshot');
 }}};
 assert.equal((await downloadTransfer('https://trans-bin.zaloapp.com/fixture',{context,retryDelays:[0],sleep:async()=>{}})).toString(),'snapshot');
 assert.deepEqual(hosts,['trans-bin.zaloapp.com','transfersync.zaloapp.com','trans-bin.zaloapp.com','transfersync.zaloapp.com']);
 let calls=0;context.options.polyfill=async()=>{calls++;return new Response(null,{status:403});};
 await assert.rejects(()=>downloadTransfer('https://trans-bin.zaloapp.com/fixture',{context}),error=>error.code==='ZDB_TRANSFER_HTTP'&&error.status===403&&!error.refreshRequired);assert.equal(calls,1);
});
test('ZDB restarts a transfer if its body connection breaks and still enforces the size bound',async()=>{
 let calls=0;const context={options:{polyfill:async()=>++calls===1?new Response(new ReadableStream({start(controller){controller.error(new TypeError('terminated'));}})):new Response('snapshot')}};
 assert.equal((await downloadTransfer('https://trans-bin.zaloapp.com/fixture',{context,retryDelays:[0],sleep:async()=>{}})).toString(),'snapshot');assert.equal(calls,2);
 calls=0;context.options.polyfill=async()=>{calls++;return new Response('oversized');};
 await assert.rejects(()=>downloadTransfer('https://trans-bin.zaloapp.com/fixture',{context,limit:2,retryDelays:[0],sleep:async()=>{}}),/giới hạn/);assert.equal(calls,1);
});
