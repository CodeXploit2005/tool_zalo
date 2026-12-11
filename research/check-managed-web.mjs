// Minimal read-only feasibility probe: dedicated profile, CDP pipe, no extension,
// no installed SDK, no network debugging port, no existing Chrome profile access.
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {saveWebSnapshot} from '../activity-account-store.mjs';
import {parseWebReactions} from '../web-reaction-import.mjs';
const root=path.resolve(import.meta.dirname,'..');
const profile=path.join(root,'sessions','research-managed-web');
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe';
fs.mkdirSync(profile,{recursive:true});
const child=spawn(chrome,[...(process.argv.includes('--headed')?[]:['--headless=new']),'--remote-debugging-pipe',`--user-data-dir=${profile}`,'--no-first-run','--no-default-browser-check','about:blank'],{windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
let sequence=0,buffer='',closed=false;const pending=new Map();
child.stdio[4].on('data',chunk=>{buffer+=chunk.toString();for(;;){const pos=buffer.indexOf('\0');if(pos<0)break;const raw=buffer.slice(0,pos);buffer=buffer.slice(pos+1);let message;try{message=JSON.parse(raw);}catch{continue;}const callback=pending.get(message.id);if(callback){pending.delete(message.id);message.error?callback.reject(Error(message.error.message)):callback.resolve(message.result);}}});
child.on('error',err=>{for(const p of pending.values())p.reject(err);pending.clear();});
child.on('exit',()=>{closed=true;for(const p of pending.values())p.reject(Error('Dedicated Chrome exited'));pending.clear();});
function call(method,params={},sessionId){return new Promise((resolve,reject)=>{const id=++sequence;const timer=setTimeout(()=>{pending.delete(id);reject(Error(`${method} timed out`));},15000);pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});child.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});}
try{
 const version=await call('Browser.getVersion');
 const target=await call('Target.createTarget',{url:'about:blank'});
 const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
 await call('Page.enable',{},sessionId);
 await call('Page.navigate',{url:'https://chat.zalo.me/'},sessionId);
 let state;
 for(let i=0;i<20;i++){
  await new Promise(resolve=>setTimeout(resolve,1000));
  const result=await call('Runtime.evaluate',{expression:`JSON.stringify({url:location.href,title:document.title,ready:document.readyState,hasApp:location.origin==='https://chat.zalo.me' && !!document.querySelector('#sidebarNav, #contact-search-input, [data-id="div_Main_TabMsg"]'),hasQr:!!document.querySelector('canvas, img[src^="data:image"]'),text:document.body?.innerText?.slice(0,700)})`,returnByValue:true},sessionId);
  state=JSON.parse(result.result.value);if(state.ready==='complete'&&(state.text||state.hasApp))break;
 }
 if(process.argv.includes('--wait-login') && !state.hasApp){
  fs.mkdirSync(path.join(root,'outputs'),{recursive:true});
  await new Promise(resolve=>setTimeout(resolve,2500));
  const capture=await call('Page.captureScreenshot',{format:'png'},sessionId);
  fs.writeFileSync(path.join(root,'outputs','managed-web-login.png'),Buffer.from(capture.data,'base64'));
  console.log(JSON.stringify({status:'waiting_manual_login',image:'outputs/managed-web-login.png'}));
  for(let i=0;i<60;i++){
   await new Promise(resolve=>setTimeout(resolve,2000));
   const result=await call('Runtime.evaluate',{expression:`JSON.stringify({url:location.href,title:document.title,hasApp:location.origin==='https://chat.zalo.me' && !!document.querySelector('#sidebarNav, #contact-search-input, [data-id="div_Main_TabMsg"]')})`,returnByValue:true},sessionId);
   if(result.result?.value){state=JSON.parse(result.result.value);if(state.hasApp)break;}
  }
 }
 // Read only same-origin account/cache metadata. Never output raw IDs, cookies or messages.
 const targetSummary=await call('Target.getTargets');
 let cache={};if(state.url.startsWith('https://chat.zalo.me/')){
 const result=await call('Runtime.evaluate',{expression:`JSON.stringify({hasAccount:!!(localStorage.getItem('sh_z_recentuid')||localStorage.getItem('z_recentuid')),hasAccountIndex:!!localStorage.getItem('sh_user_ids'),reactionPartitions:Object.keys(localStorage).filter(k=>/^\\d+_react$/.test(k)).length})`,returnByValue:true},sessionId);cache=JSON.parse(result.result.value);
 }
 let extraction = null;
 if(state.hasApp && state.url.startsWith('https://chat.zalo.me/')){
  const exporter=fs.readFileSync(path.join(root,'browser-extension','exporter.mjs'),'utf8').replace(/^export /gm,'');
  const result=await call('Runtime.evaluate',{expression:`(async()=>{${exporter};return JSON.stringify(await collectSnapshot({storage:localStorage,indexedDB}));})()`,awaitPromise:true,returnByValue:true},sessionId);
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
  const snapshot=JSON.parse(result.result.value);
  fs.writeFileSync(path.join(profile,'last-export.json'),JSON.stringify(snapshot));
  const fresh=parseWebReactions(snapshot,{selfUid:snapshot.accountUid});
  extraction={accountVerified:true,messageSnapshots:snapshot.reactions.length,freshGroups:fresh.length,freshReactorUids:new Set(fresh.flatMap(g=>g.members.map(m=>m.uid))).size,coverage:snapshot.coverage};
  const index=process.argv.indexOf('--workspace');
  if(index>=0){
   const wid=process.argv[index+1];
   if(!/^[a-zA-Z0-9_-]{4,64}$/.test(wid||''))throw Error('Invalid workspace');
   const directory=path.join(root,'sessions',wid);
   if(!fs.existsSync(path.join(directory,`${snapshot.accountUid}.json`)))throw Error('Source account not registered in target tool workspace');
   const saved=saveWebSnapshot(directory,snapshot);
   extraction.savedGroups=Object.keys(saved.groups).length;
   extraction.savedReactorUids=new Set(saved.members.map(m=>m.uid)).size;
  }
 }
 const report={checkedAt:new Date().toISOString(),browser:version.product,transport:'CDP pipe, dedicated profile',extensionRequired:false,publicWebLoaded:!state.url.startsWith('chrome-error:'),url:state.url,title:state.title,loggedIn:state.hasApp,loginRequired:!state.hasApp,cache,extraction,openPages:targetSummary.targetInfos.filter(t=>t.type==='page').map(t=>({url:t.url,title:t.title}))};
 fs.mkdirSync(path.join(root,'outputs'),{recursive:true});
 fs.writeFileSync(path.join(root,'outputs','managed-web-feasibility.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));
}finally{try{if(!closed)await call('Browser.close');}catch{child.kill();}}
