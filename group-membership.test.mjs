import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {saveGroupMembership,readGroupMembership,filterCurrentSavedGroups} from './group-membership.mjs';
import {mergeGroupActivity} from './dashboard/src/lib/group-sync.mjs';
test('a removed group cannot be resurrected by saved scans or polling; offline archive remains explicit',()=>{
 const live=[{grid:'111',name:'Live'}],saved=[{grid:'111',name:'Old',activityUpdatedAt:'2026-12-12'},{grid:'222',name:'Deleted test'}];
 assert.deepEqual(mergeGroupActivity(live,saved).map(g=>g.grid),['111']);assert.deepEqual(mergeGroupActivity([],saved),[]);assert.equal(mergeGroupActivity([],saved,{allowSavedOnly:true}).length,2);
 const polled=mergeGroupActivity([{grid:'111',activityUpdatedAt:'2026-12-01'}],[{grid:'111',activityUpdatedAt:'2026-12-12'}]);assert.equal(polled[0].activityUpdatedAt,'2026-12-12');
 assert.equal(mergeGroupActivity([{grid:'111',ownerUid:'a'}],[{grid:'111',ownerUid:'b',hasSavedActivity:true}])[0].hasSavedActivity,undefined);
});
test('authoritative membership persists by account, preserves long IDs, and does not overwrite on malformed response',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'zalo-membership-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));const id='8628974883592170123';
 saveGroupMembership(root,'123',{version:'1',gridVerMap:{[id]:'v'}});assert.deepEqual(Object.keys(filterCurrentSavedGroups(root,'123',{[id]:{},'222':{}})),[id]);
 assert.throws(()=>saveGroupMembership(root,'123',{}));assert.deepEqual(readGroupMembership(root,'123').grids,[id]);assert.equal(readGroupMembership(root,'456'),null);
 saveGroupMembership(root,'123',{gridVerMap:{}});assert.deepEqual(filterCurrentSavedGroups(root,'123',{[id]:{}}),{});
});
