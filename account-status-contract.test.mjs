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

async function fixture(t, scenarios, activeUid) {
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
import fs from 'node:fs';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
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
  return {listener,getContext:()=>context,
   async getAllGroups(){
    fs.appendFileSync(path.join(import.meta.dirname,'groupCalls'),uid+',');
    if(fs.existsSync(path.join(import.meta.dirname,'limited')))return {gridVerMap:{999:1}};
    return {gridVerMap:{[uid]:1,999:1}}},
   async getGroupInfo(keys){
    if(fs.existsSync(path.join(import.meta.dirname,'limited')))throw Object.assign(Error('HTTP 429'),{status:429});
    return {gridInfoMap:Object.fromEntries(keys.map(key=>[key,{
     name:'Group '+key,totalMember:10,adminIds:key==='999'?['222']:[],
   }]))}},
   async getAllFriends(){
    fs.appendFileSync(path.join(import.meta.dirname,'friendCalls'),uid+',');
    if(fs.existsSync(path.join(import.meta.dirname,'limited')))throw Object.assign(Error('HTTP 429'),{status:429});
    return [uid,'999'].map(id=>({userId:id,displayName:'Friend '+id}))},
   async fetchAccountInfo(){
   calls++;
   if(credentials.imei==='catalog'){
    if(uid==='111' && calls===1){
     fs.writeFileSync(path.join(import.meta.dirname,'waiting'),'');
     while(!fs.existsSync(path.join(import.meta.dirname,'continue'))) await delay(10);
    }
    return {profile:{userId:uid,displayName:'Same name'}};
   }
   if(credentials.imei==='malformed')return {};
   if(calls>1)throw Error('second profile read is temporarily unavailable');
   return {profile:{userId:uid,displayName:'Verified fixture '+uid,avatar:'verified-avatar'}};
  }};
 }
}`);
 const wid = 'account-status-workspace';
 const directory = path.join(root,wid);
 fs.mkdirSync(directory);
 for(const [uid,imei] of scenarios) fs.writeFileSync(path.join(directory,`${uid}.json`),JSON.stringify({
  uid,imei,userAgent:uid,cookies:[{key:'fixture',value:'test-only'}],
  name:`Saved fixture ${uid}`,phone:'saved-phone',avatar:'saved-avatar',savedAt:'2026-12-12T00:00:00.000Z',
 }));
 fs.writeFileSync(path.join(directory,'_active.txt'),activeUid);
 server = await launch(root,registerFile);
 const headers = {'X-Workspace-Id':wid,'Content-Type':'application/json'};
 return {root,directory,server,headers};
}

test('same-name accounts retain separate catalogs after a slow profile read, merge and switch back', async t => {
 const {root,directory,server,headers} = await fixture(t,[['111','catalog'],['222','catalog']],'111');
 const request = (route,options={}) => fetch(server.url+'/api/'+route,{headers,...options,signal:AbortSignal.timeout(15000)});
 const read = async route => {
  const response = await request(route);
  assert.equal(response.status,200,route);
  return response.json();
 };
 const select = async uid => {
  const response = await request('accounts/switch',{method:'POST',body:JSON.stringify({uid})});
  assert.equal((await response.json()).activeUid,uid);
 };
 const slow = request('me');
 for(let i=0;i<300 && !fs.existsSync(path.join(root,'waiting'));i++) await new Promise(resolve=>setTimeout(resolve,10));
 assert.ok(fs.existsSync(path.join(root,'waiting')));
 await select('222');
 fs.writeFileSync(path.join(root,'continue'),'');
 assert.equal((await slow).status,409);
 assert.equal((await read('me')).uid,'222');
 assert.equal(fs.readFileSync(path.join(directory,'_active.txt'),'utf8'),'222');

 for(const uid of ['111','222']) {
  const target = path.join(directory,'activity',uid);
  fs.mkdirSync(target,{recursive:true});
  fs.writeFileSync(path.join(target,'scan_groups.json'),JSON.stringify({'999':{grid:'999',name:'Saved '+uid}}));
 }
 for(const [route,id] of [['groups','grid'],['friends','uid']]) {
  assert.equal((await request(route+'?accountUid=invalid')).status,400);
  for(const uid of ['111','222','111']) {
   const rows = (await read(route+'?accountUid='+uid))[route];
   assert.deepEqual(rows.map(row=>row[id]).sort(),[uid,'999']);
   assert.ok(rows.every(row=>row.ownerUid===uid));
  }
  const rows = (await read(route+'?all=1'))[route];
  assert.deepEqual(rows.map(row=>row[id]).sort(),['111','222','999']);
  const shared = rows.find(row=>row[id]==='999');
  assert.deepEqual(shared.ownerUids.sort(),['111','222']);
  if(route==='groups') assert.equal(shared.ownerUid,'222');
  assert.ok((await read(route))[route].every(row=>row.ownerUid==='222'));
 }
 assert.deepEqual((await read('activity/groups?all=1')).groups.map(row=>row.ownerUid).sort(),['111','222']);
 assert.equal((await read('activity/groups?accountUid=111')).groups[0].name,'Saved 111');
 await select('111');
 const me = await read('me');
 assert.equal(me.uid,'111');
 assert.ok(me.accounts.every(account=>account.name==='Same name'));
 for(const kind of ['groups','friends']) {
  const result = await read(kind+'?preferCached=1');
  assert.ok(result[kind].every(row=>row.ownerUid==='111'));
  assert.equal(result.cached,true);
  assert.equal(fs.readFileSync(path.join(root,kind.slice(0,-1)+'Calls'),'utf8'),'111,222,');
 }
});

test('catalog HTTP requests reuse cached reads and respect cooldown on forced refresh', async t => {
 const {root,server,headers} = await fixture(t,[['222','healthy']],'222');
 const request = route => fetch(server.url+'/api/'+route,{headers,signal:AbortSignal.timeout(10000)});
 const read = async route => {
  const response = await request(route);
  assert.equal(response.status,200);
  return response.json();
 };
 await read('me');
 const pair = async () => {
  const start = performance.now();
  const results = await Promise.all(['groups','friends'].map(kind=>read(kind+'?accountUid=222&preferCached=1')));
  return {ms:performance.now()-start,results};
 };
 const first = await pair();
 const times = [];
 for(let i=0;i<10;i++) {
  const next = await pair();
  assert.ok(next.results.every(r=>r.cached && !r.needsRefresh));
  times.push(next.ms);
 }
 times.sort((a,b)=>a-b);
 t.diagnostic(`Local API pair, mock SDK: first ${first.ms.toFixed(1)} ms, median of 10 cached ${((times[4]+times[5])/2).toFixed(1)} ms`);
 for(const file of ['groupCalls','friendCalls']) assert.equal(fs.readFileSync(path.join(root,file),'utf8'),'222,');
 fs.writeFileSync(path.join(root,'limited'),'');
 const groups = await read('groups?force=1');
 assert.deepEqual(groups.groups.map(row=>row.grid),['999']);
 assert.deepEqual(groups.partialUids,['222']);
 assert.equal(groups.groups[0].name,'Group 999');
 assert.equal(groups.groups[0].isAdmin,false);
 assert.ok(groups.retryAt>Date.now());
 const friends = await read('friends?force=1');
 assert.deepEqual(friends.friends,first.results[1].friends);
 assert.deepEqual(friends.staleUids,['222']);
 assert.ok(friends.retryAt>Date.now());
 assert.equal((await read('friends?force=1')).retryAt,friends.retryAt);
 assert.equal(fs.readFileSync(path.join(root,'friendCalls'),'utf8'),'222,222,');
});

test('cold 429 responses expose the same retry deadline without repeat reads', async t => {
 const {root,server,headers} = await fixture(t,[['222','healthy']],'222');
 fs.writeFileSync(path.join(root,'limited'),'');
 const deadlines = [];
 for(let i=0;i<2;i++) {
  const response = await fetch(server.url+'/api/friends?force=1',{headers});
  assert.equal(response.status,429);
  assert.ok(Number(response.headers.get('Retry-After')) > 0);
  deadlines.push((await response.json()).retryAt);
 }
 assert.equal(deadlines[0],deadlines[1]);
 assert.ok(deadlines[0]>Date.now());
 assert.equal(fs.readFileSync(path.join(root,'friendCalls'),'utf8'),'222,');
});

test('account status preserves selected identity and distinguishes failed verification from a live account', async t => {
 const scenarios = [['111','healthy'],['222','offline'],['333','expired'],['444','malformed']];
 const {server,headers} = await fixture(t,scenarios,'222');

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
