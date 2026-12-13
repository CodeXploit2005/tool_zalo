import test from 'node:test';import assert from 'node:assert/strict';import {collectPhoneActivity} from './phone-activity.mjs';
test('older phone stickers and text collect senders with per-group evidence; attachment IDs are not people',()=>{
 const old=Date.now()-60*86400000;const result=collectPhoneActivity([{type:1,threadId:'333',messages:[{uidFrom:'111',ts:old,msgType:36,content:JSON.stringify({id:'999',catId:4})},{uidFrom:'222',ts:old+1,msgType:1,content:'hello',meta:{mentions:[{uid:'444'}]}}]},{type:0,threadId:'555',messages:[{uidFrom:'777'}]}],{accountUid:'123',days:90,fromMs:old-1000});
 assert.deepEqual([...result.rows.values()].map(m=>m.uid).sort(),['111','222','444']);assert.equal(result.report.groups['333'].messages,2);assert.equal(result.report.groups['333'].oldestTs,old);assert.equal(result.report.days,90);assert.equal(result.report.groups['333'].messageTypes['36'],1);assert.equal(JSON.stringify(result.report).includes('hello'),false);
});
test('unresolved group/sender IDs stay diagnostic and are never guessed from sticker or message IDs',()=>{
 const result=collectPhoneActivity([{type:1,threadId:null,messages:[{uidFrom:'111'}]},{type:1,threadId:'333',messages:[{uidFrom:null,msgId:'999',msgType:36,content:'{"id":"888"}',meta:{quote:{ownerId:'222'}}}]}],{accountUid:'123',days:90});
 assert.equal(result.report.unresolved.conversations,1);assert.equal(result.report.groups['333'].unresolvedSenderMessages,1);assert.deepEqual([...result.rows.values()].map(m=>m.uid),['222']);
});
test('mentions alone do not establish that someone sent a message',()=>{
 const {rows}=collectPhoneActivity([{type:1,threadId:'333',messages:[{uidFrom:'111',mentions:[{uid:'222'}]}]}],{accountUid:'123'});
 assert.equal(rows.get('333_111').fromChat,true);
 assert.equal(rows.get('333_222').fromChat,false);
});
