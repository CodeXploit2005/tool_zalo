import test from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {once} from 'node:events';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
import {saveWebSnapshot} from './activity-account-store.mjs';
import {saveGroupMembership} from './group-membership.mjs';
async function launch(root){
 const child=spawn(process.execPath,['web-ui.mjs'],{cwd:import.meta.dirname,env:{...process.env,PORT:'0',NODE_ENV:'test',ZALO_DATA_DIR:root,SESSION_SECRET:'contract-test-key-for-zalo-store-1234567890'},windowsHide:true,stdio:['ignore','pipe','pipe']});
 const url=await new Promise((resolve,reject)=>{let text='';const timer=setTimeout(()=>reject(Error('Backend startup timed out')),15000);child.on('error',reject);child.on('exit',code=>{clearTimeout(timer);reject(Error('Backend exited '+code));});child.stdout.on('data',chunk=>{text+=chunk;const match=text.match(/http:\/\/localhost:(\d+)/);if(match){clearTimeout(timer);resolve('http://127.0.0.1:'+match[1]);}});});
 return {child,url,stop:async()=>{if(child.exitCode!==null)return;child.kill();await once(child,'exit');}};
}
test('real backend returns 401 for protected reads without session and keeps saved evidence across restart',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'zalo-api-contract-'));let server;
 t.after(async()=>{await server?.stop();fs.rmSync(root,{recursive:true,force:true});});
 const wid='test-workspace',directory=path.join(root,wid);fs.mkdirSync(directory,{recursive:true});fs.writeFileSync(path.join(directory,'111.json'),JSON.stringify({uid:'111',cookies:[],imei:'test-only',userAgent:'test-only'}));fs.writeFileSync(path.join(directory,'_active.txt'),'111');
 saveWebSnapshot(directory,{format:'zalo-web-activity/v1',accountUid:'111',groups:[{grid:'333',name:'Fixture group',total:100}],reactions:[{idTo:'g333',msgType:'chat.reaction',rMsgId:'444',lastUpdate:1,reactions:{'222':{'5':1}}}]});
 fs.writeFileSync(path.join(directory,'activity','111','scan_groups.json'),JSON.stringify({'333':{grid:'333',name:'Fixture group',total:120,ownerUid:'111',hasSavedActivity:true,activityUpdatedAt:'2026-12-12T00:00:00.000Z'}}));
 server=await launch(root);
 for(const [route,method] of [['/api/groups','GET'],['/api/members?grid=333','GET'],['/api/sync-phone','POST'],['/api/sync-zdb','POST']]){
  const response=await fetch(server.url+route,{method,headers:{'Content-Type':'application/json'},...(method==='POST'?{body:'{}'}:{})});assert.equal(response.status,401,route);assert.equal((await response.json()).reason,'not_logged_in');
 }
 const headers={'X-Workspace-Id':wid};let response=await fetch(server.url+'/api/members?grid=333&cached=1',{headers});assert.equal(response.status,200);const result=await response.json();assert.equal(result.source,'saved');assert.equal(result.totalMember,120);assert.equal(result.connectionVerified,false);assert.deepEqual(result.members.map(m=>m.uid),['222']);
 const raw=fs.readFileSync(path.join(directory,'111.json'),'utf8');assert.equal(JSON.parse(raw).format,'zalo-session/aes-gcm-v1');assert.equal(raw.includes('test-only'),false);
 await server.stop();server=await launch(root);response=await fetch(server.url+'/api/accounts',{headers});const accounts=await response.json();assert.equal(accounts.accounts.length,1);response=await fetch(server.url+'/api/members?grid=333&cached=1',{headers});assert.equal((await response.json()).members.length,1);
 saveGroupMembership(directory,'111',{gridVerMap:{}});
 response=await fetch(server.url+'/api/activity/groups',{headers});assert.equal((await response.json()).groups.length,0);
 response=await fetch(server.url+'/api/members?grid=333&cached=1',{headers});assert.equal(response.status,404);assert.equal((await response.json()).reason,'group_not_joined');
 assert.equal(fs.existsSync(path.join(directory,'activity','111','web.json')),true,'leaving a group keeps archived evidence');
});
