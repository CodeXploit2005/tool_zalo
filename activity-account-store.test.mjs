import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { saveWebSnapshot, readAccountActivity, validateWebSnapshot } from './activity-account-store.mjs';
import { createPairingCode, verifyPairingCode } from './web-activity-pairing.mjs';
import { identifyAccount, collectSnapshot, matchesReactionDatabase } from './browser-extension/exporter.mjs';
const row = (uid, update = 1) => ({idTo:'g555', msgType:'chat.reaction', rMsgId:'999999999999999999',lastUpdate:update,reactions:{[uid]:{'5':2}, '0':{'3':1}}});
const snapshot = (accountUid, uid, update) => ({format:'zalo-web-activity/v1',accountUid,reactions:[row(uid,update)]});
function temporary(t) { const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zalo-activity-')); t.after(()=>fs.rmSync(dir,{recursive:true,force:true})); return dir; }
function storage(uid='222') { const values={sh_z_recentuid:uid, sh_user_ids:JSON.stringify(['111','222']), '0_react':JSON.stringify([row('777')]),'1_react':JSON.stringify([row('888')])};return {getItem:k=>values[k]??null}; }
test('two accounts in the same group remain isolated across restart and repeated import', t=>{
 const dir=temporary(t); saveWebSnapshot(dir,snapshot('111','777'));saveWebSnapshot(dir,snapshot('222','888'));saveWebSnapshot(dir,snapshot('111','777'));
 assert.deepEqual(readAccountActivity(dir,'111').members.map(m=>m.uid).sort(),['111','777']);
 assert.deepEqual(readAccountActivity(dir,'222').members.map(m=>m.uid).sort(),['222','888']);
 assert.equal(readAccountActivity(dir,'111').snapshots.length,1);
 assert.equal(readAccountActivity(dir,'333').members.length,0);
 assert.throws(()=>saveWebSnapshot(dir,snapshot('111','777'),'222'),/khác/);
});
test('newer message snapshot removes withdrawn actors and older replay cannot resurrect them',t=>{
 const dir=temporary(t);saveWebSnapshot(dir,snapshot('111','777',1));saveWebSnapshot(dir,snapshot('111','888',3));saveWebSnapshot(dir,snapshot('111','777',2));
 assert.deepEqual(readAccountActivity(dir,'111').members.map(m=>m.uid).sort(),['111','888']);
 assert.throws(()=>validateWebSnapshot([row('777')]),/định danh/);
});
test('source account resolves storage index rather than hardcoding account zero',async()=>{
 assert.deepEqual(identifyAccount(storage()),{accountUid:'222',prefix:'1'});
 const result=await collectSnapshot({storage:storage(),indexedDB:null});
 assert.equal(result.accountUid,'222');assert.ok(result.reactions[0].reactions['888']);assert.equal(result.reactions[0].reactions['777'],undefined);
 assert.throws(()=>identifyAccount(storage('333')),/ánh xạ/);
 assert.equal(matchesReactionDatabase('r_db_0',{prefix:'1',accountUid:'222'}),false);
 assert.equal(matchesReactionDatabase('r_db_1',{prefix:'1',accountUid:'222'}),true);
});
test('changing account during IndexedDB enumeration rejects the snapshot',async()=>{
 let uid='111';const source={getItem:k=>k==='sh_z_recentuid'?uid:storage().getItem(k)};
 await assert.rejects(collectSnapshot({storage:source,indexedDB:{databases:async()=>{uid='222';return [];}}}),/tài khoản/i);
});
test('pairing is scoped, expires, rotates, and rejects traversal',t=>{
 const root=temporary(t),wid='test-workspace',dir=path.join(root,wid); const first=createPairingCode(dir,wid,1000);
 assert.equal(verifyPairingCode(root,first.pairingCode,1001),wid);
 assert.throws(()=>verifyPairingCode(root,first.pairingCode,1000+91*86400000));
 const next=createPairingCode(dir,wid,2000);assert.throws(()=>verifyPairingCode(root,first.pairingCode,2001));assert.equal(verifyPairingCode(root,next.pairingCode,2001),wid);
 assert.throws(()=>verifyPairingCode(root,'../test.'+'a'.repeat(48)));
});
test('legacy Web snapshots recover reaction types by group and UID', t=>{
 const dir=temporary(t);
 saveWebSnapshot(dir,snapshot('111','777'));
 const file=path.join(dir,'activity','111','web.json');
 const data=JSON.parse(fs.readFileSync(file,'utf8'));
 for(const m of data.members) delete m.reactionTypes;
 fs.writeFileSync(file,JSON.stringify(data));
 const recovered=readAccountActivity(dir,'111');
 assert.deepEqual(recovered.members.find(m=>m.uid==='777').reactionTypes,[5]);
 assert.deepEqual(recovered.members.find(m=>m.uid==='111').reactionTypes,[3]);
});
