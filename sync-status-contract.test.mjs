import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

async function launch(root, registerFile) {
 const child = spawn(process.execPath, ['--import', pathToFileURL(registerFile).href, 'web-ui.mjs'], {
  cwd: import.meta.dirname,
  env: {...process.env, PORT:'0', NODE_ENV:'test', ZALO_DATA_DIR:root, SESSION_SECRET:'sync-status-fixture-key-12345678901234567890'},
  windowsHide:true, stdio:['ignore','pipe','pipe'],
 });
 const url = await new Promise((resolve,reject) => {
  let output = '', errors = '';
  const timer = setTimeout(() => reject(Error('Backend startup timed out')),15000);
  child.on('error',reject);
  child.stderr.on('data',chunk => {errors += chunk;});
  child.on('exit',code => {clearTimeout(timer);reject(Error('Backend exited '+code+': '+errors));});
  child.stdout.on('data',chunk => {
   output += chunk;
   const match = output.match(/http:\/\/localhost:(\d+)/);
   if (match) {clearTimeout(timer);resolve('http://127.0.0.1:'+match[1]);}
  });
 });
 return {url, async stop() {if(child.exitCode !== null)return;child.kill();await once(child,'exit');}};
}

async function settled(url, headers, uid) {
 const deadline = Date.now()+5000;
 while(Date.now()<deadline) {
  const response = await fetch(url+'/api/sync-phone/status?accountUid='+uid,{headers});
  assert.equal(response.status,200);
  const status = await response.json();
  if(!status.running && status.status !== 'idle')return status;
  await new Promise(resolve=>setTimeout(resolve,20));
 }
 throw Error('Phone fixture did not reach a terminal state');
}

test('phone sync reports the requested owner, excludes concurrent jobs, and persists verified success or failure',async t=>{
 const root=fs.mkdtempSync(path.join(import.meta.dirname,'.zalo-sync-status-'));
 let server;
 t.after(async()=>{
  await server?.stop();
  const target=path.resolve(root);
  assert.equal(path.dirname(target),path.resolve(import.meta.dirname));
  assert.ok(path.basename(target).startsWith('.zalo-sync-status-'));
  fs.rmSync(target,{recursive:true,force:true});
 });
 const sdkFile=path.join(root,'sdk-fixture.mjs'),registerFile=path.join(root,'register-fixture.mjs');
 const transferFile=path.join(root,'transfer-fixture.mjs'),codecFile=path.join(root,'codec-fixture.mjs'),inspectFile=path.join(root,'inspect-fixture.mjs');
 fs.writeFileSync(registerFile,`import {registerHooks} from 'node:module';
const fixtures=${JSON.stringify({'zca-js':pathToFileURL(sdkFile).href,'./zdb-transfer.mjs':pathToFileURL(transferFile).href,'./zdb-codec.mjs':pathToFileURL(codecFile).href,'./zdb-inspect.mjs':pathToFileURL(inspectFile).href})};
registerHooks({resolve(specifier,context,next){return fixtures[specifier]?{url:fixtures[specifier],shortCircuit:true}:next(specifier,context);}});`);
 fs.writeFileSync(transferFile,`export async function requestZdbSnapshot(api,{onProgress=()=>{}}={}){onProgress('syncing','Phone fixture confirmed');await new Promise(resolve=>setTimeout(resolve,50));return {privateKey:'fixture',info:{url:'fixture',encrypted_key:'fixture'}};}
export async function downloadTransfer(){return Buffer.from('fixture');}
export async function resolveMobileIds(){return {gids:{'999':'999'},fids:{}};}`);
 fs.writeFileSync(codecFile,`export function verifyZdbDownload(){};export function decryptZdbKey(){return 'fixture';};export function decryptZdb(){return Buffer.from('fixture');};export async function unpackZdb(){return [{name:'999.db',data:Buffer.from('fixture')}];}`);
 fs.writeFileSync(inspectFile,`export function groupToken(){return '999';};export async function inspectZdbEntries(){return {members:[],report:{targetFiles:1,reactorUids:0,messages:1}};}`);
 fs.writeFileSync(sdkFile,`import {EventEmitter} from 'node:events';
export const ThreadType={User:0,Group:1};export const LoginQRCallbackEventType={};
class Listener extends EventEmitter {
 constructor(){super();this.ws=null;this.cipherKey=undefined;}
 start(){if(this.ws)throw Error('Already started');this.ws=new EventEmitter();this.ws.readyState=0;setImmediate(()=>{if(!this.ws)return;this.ws.readyState=1;this.emit('connected');this.cipherKey='fixture-only';this.emit('cipher_key',this.cipherKey);});}
 stop(){const old=this.ws;if(!old)return;this.ws=null;this.cipherKey=undefined;old.readyState=3;old.emit('close',1000);this.emit('disconnected',1000);this.emit('closed',1000);}
 requestOldReactions(){setImmediate(()=>this.emit('old_reactions',[],true));}
 requestOldMessages(){}
}
export class Zalo {async login(credentials){
 const uid=credentials.userAgent,listener=new Listener();
 const context={uid,imei:credentials.imei,userAgent:uid,cookie:{serializeSync:()=>({cookies:[{key:'fixture',value:'test-only'}]})}};
 return {listener,getContext:()=>context,fetchAccountInfo:async()=>({profile:{userId:uid,displayName:'Fixture '+uid}}),
 getGroupInfo:async()=>({gridInfoMap:{'999':{name:'Fixture group',totalMember:100,setting:{}}}}),
 custom(){throw Error('Fixture ZDB transfer rejected');},
 async syncMessages(options){
  options.onProgress?.({type:'device_status',status:4});
  if(uid==='333')throw Error('The sync request was rejected on the phone');
  options.onProgress?.({type:'conversations',total:1});
  await new Promise(resolve=>setTimeout(resolve,250));
  options.onProgress?.({type:'messages',messages:1,conversations:1,totalConversations:1});
  return {conversations:[{threadId:'999',type:1,messages:[{uidFrom:'444',ts:Date.now(),msgType:1,content:'fixture'}]}],errors:[]};
 }};
}}`);
 const wid='sync-status-workspace',directory=path.join(root,wid);
 fs.mkdirSync(directory);
 for(const uid of ['111','222','333'])fs.writeFileSync(path.join(directory,uid+'.json'),JSON.stringify({uid,imei:'fixture',userAgent:uid,cookies:[{key:'fixture',value:'test-only'}],name:'Fixture '+uid}));
 fs.writeFileSync(path.join(directory,'_active.txt'),'222');
 const oldZdbStatusDirectory=path.join(directory,'activity','222');
 fs.mkdirSync(oldZdbStatusDirectory,{recursive:true});
 fs.writeFileSync(path.join(oldZdbStatusDirectory,'zdb_status.json'),JSON.stringify({running:false,status:'partial',accountUid:'222',warning:'Dữ liệu điện thoại đã nhận và đọc xong, nhưng chưa tìm thấy UID cảm xúc của nhóm trong định dạng được hỗ trợ.',report:{targetFiles:1,reactorUids:0}}));
 server=await launch(root,registerFile);
 const headers={'X-Workspace-Id':wid,'Content-Type':'application/json'};
 const send=(route,body)=>fetch(server.url+route,{method:'POST',headers,body:JSON.stringify(body)});
 let oldZdbResponse=await fetch(server.url+'/api/sync-zdb/status?accountUid=222',{headers});
 let oldZdb=await oldZdbResponse.json();
 assert.match(oldZdb.warning,/Cảm xúc từ Zalo Web/,'Legacy persisted ZDB warnings are refreshed from the report');
 assert.doesNotMatch(oldZdb.warning,/định dạng được hỗ trợ/);

 const concurrent=await Promise.all([send('/api/sync-phone',{accountUid:'111',days:90}),send('/api/sync-phone',{accountUid:'111',days:90})]);
 assert.deepEqual(concurrent.map(response=>response.status).sort(),[202,409],'Only one phone job may be created while connection verification is pending');
 const started=await concurrent.find(response=>response.status===202).json();
 assert.equal(started.accountUid,'111');
 assert.equal(started.running,true);
 let response=await send('/api/sync-zdb',{accountUid:'111',grid:'999'});
 assert.equal(response.status,409,'ZDB cannot overlap the running phone sync');
 response=await fetch(server.url+'/api/sync-phone/status',{headers});
 assert.equal((await response.json()).status,'idle','A secondary owner job is not returned as the active account status');
 let result=await settled(server.url,headers,'111');
 assert.equal(result.status,'done');
 assert.equal(result.running,false);
 assert.equal(result.syncCompleted,true);
 assert.equal(result.accountUid,'111');
 assert.equal(result.days,90);
 assert.equal(result.addedUsers,1);
 assert.ok(result.completedAt);
 const saved=JSON.parse(fs.readFileSync(path.join(directory,'sync_status_111.json'),'utf8'));
 assert.equal(saved.status,'done');
 assert.equal(saved.running,false);
 assert.equal(saved.syncCompleted,true);

 response=await send('/api/sync-phone',{accountUid:'333',days:30});
 assert.equal(response.status,202);
 result=await settled(server.url,headers,'333');
 assert.equal(result.status,'error');
 assert.equal(result.running,false);
 assert.notEqual(result.syncCompleted,true);
 assert.match(result.error||result.message,/rejected on the phone/);
 assert.ok(result.completedAt);
 const failed=JSON.parse(fs.readFileSync(path.join(directory,'sync_status_333.json'),'utf8'));
 assert.equal(failed.status,'error');
 assert.equal(failed.running,false);

 response=await send('/api/sync-zdb',{accountUid:'111',grid:'999'});
 assert.equal(response.status,202);
 let zdb;
 const deadline=Date.now()+5000;
 do{
  response=await fetch(server.url+'/api/sync-zdb/status?accountUid=111',{headers});
  zdb=await response.json();
  if(!zdb.running)break;
  await new Promise(resolve=>setTimeout(resolve,20));
 }while(Date.now()<deadline);
 assert.equal(zdb.running,false);
 assert.equal(zdb.syncCompleted,true,'Successfully transferred and decoded data is distinct from reactor coverage');
 assert.equal(zdb.status,'partial');
 assert.equal(zdb.report.reactorUids,0);
 assert.ok(zdb.warning,'Limited reactor coverage remains visible instead of claiming all members were found');
 assert.ok(zdb.completedAt);
 const zdbSaved=JSON.parse(fs.readFileSync(path.join(directory,'activity','111','zdb_status.json'),'utf8'));
 assert.equal(zdbSaved.syncCompleted,true);
 assert.equal(zdbSaved.running,false);
});
