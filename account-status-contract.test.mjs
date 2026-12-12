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
  env: {...process.env, PORT:'0', NODE_ENV:'test', ZALO_DATA_DIR:root, SESSION_SECRET:'account-status-fixture-key-1234567890'},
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

test('account status preserves selected identity and distinguishes failed verification from a live account', async t => {
 const root = fs.mkdtempSync(path.join(import.meta.dirname,'.zalo-account-status-'));
 let server;
 t.after(async () => {
  await server?.stop();
  const target = path.resolve(root);
  assert.equal(path.dirname(target),path.resolve(import.meta.dirname));
  assert.ok(path.basename(target).startsWith('.zalo-account-status-'));
  fs.rmSync(target,{recursive:true,force:true});
 });

 const sdkFile = path.join(root,'sdk-fixture.mjs');
 const registerFile = path.join(root,'register-fixture.mjs');
 fs.writeFileSync(registerFile, `import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){return specifier==='zca-js'?{url:${JSON.stringify(pathToFileURL(sdkFile).href)},shortCircuit:true}:next(specifier,context);}});`);
 fs.writeFileSync(sdkFile, `import {EventEmitter} from 'node:events';
export const ThreadType={User:0,Group:1};
export const LoginQRCallbackEventType={};
export class Zalo {
 async login(credentials){
  if(credentials.imei==='offline')throw Error('network disconnected');
  if(credentials.imei==='expired')throw Error('Đăng nhập thất bại');
  const uid=credentials.userAgent;
  const context={uid,imei:credentials.imei,userAgent:uid,cookie:{serializeSync:()=>({cookies:[{key:'fixture',value:'test-only'}]})}};
  const listener=new EventEmitter();listener.start=()=>{};listener.stop=()=>{};
  let calls=0;
  return {listener,getContext:()=>context,async fetchAccountInfo(){
   calls++;
   if(credentials.imei==='malformed')return {};
   if(calls>1)throw Error('second profile read is temporarily unavailable');
   return {profile:{userId:uid,displayName:'Verified fixture '+uid,avatar:'verified-avatar'}};
  }};
 }
}`);
 const wid = 'account-status-workspace';
 const directory = path.join(root,wid);
 fs.mkdirSync(directory);
 const scenarios = [['111','healthy'],['222','offline'],['333','expired'],['444','malformed']];
 for(const [uid,imei] of scenarios) fs.writeFileSync(path.join(directory,`${uid}.json`),JSON.stringify({
  uid,imei,userAgent:uid,cookies:[{key:'fixture',value:'test-only'}],
  name:`Saved fixture ${uid}`,phone:'saved-phone',avatar:'saved-avatar',savedAt:'2026-12-12T00:00:00.000Z',
 }));
 fs.writeFileSync(path.join(directory,'_active.txt'),'222');
 server = await launch(root,registerFile);
 const headers = {'X-Workspace-Id':wid,'Content-Type':'application/json'};

 let response = await fetch(server.url+'/api/me',{headers});
 assert.equal(response.status,200);
 let me = await response.json();
 assert.equal(me.loggedIn,false);
 assert.equal(me.uid,'222');
 assert.equal(me.name,'Saved fixture 222');
 assert.equal(me.avatar,'saved-avatar');
 assert.equal(me.phone,'saved-phone');
 assert.equal(me.savedAt,'2026-12-12T00:00:00.000Z');
 assert.equal(me.reason,'upstream_unavailable');
 assert.equal(me.accounts.length,4);

 response = await fetch(server.url+'/api/accounts/check',{method:'POST',headers});
 assert.equal(response.status,200);
 const checked = await response.json();
 assert.equal(checked.activeUid,'222');
 const accounts = new Map(checked.accounts.map(account=>[account.uid,account]));
 assert.equal(accounts.get('111').live,true);
 assert.equal(accounts.get('111').name,'Verified fixture 111','Check Live uses the verified profile without making a second, fallible read');
 for(const uid of ['222','333','444'])assert.equal(accounts.get(uid).live,false);
 assert.equal(accounts.get('222').checkReason,'upstream_unavailable');
 assert.equal(accounts.get('333').checkReason,'session_restore_failed');
 assert.equal(accounts.get('444').checkReason,'upstream_unavailable');
 assert.equal(accounts.get('222').name,'Saved fixture 222');

 response = await fetch(server.url+'/api/members?grid=999&accountUid=333',{headers});
 assert.equal(response.status,401);
 const unavailable = await response.json();
 assert.equal(unavailable.reason,'session_restore_failed');
 assert.equal(unavailable.accountUid,'333','A failed secondary account must not invalidate the selected account');

 response = await fetch(server.url+'/api/accounts/switch',{method:'POST',headers,body:JSON.stringify({uid:'111'})});
 assert.equal(response.status,200);
 response = await fetch(server.url+'/api/me',{headers});
 me = await response.json();
 assert.equal(me.loggedIn,true);
 assert.equal(me.uid,'111');
 assert.equal(me.name,'Verified fixture 111');
 assert.equal(me.avatar,'verified-avatar');
});
