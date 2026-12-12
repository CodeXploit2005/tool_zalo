import test from 'node:test';import assert from 'node:assert/strict';
import {collectGroupLinkMembers,collectReminderMembers,collectRelatedFriends} from './member-sources.mjs';
test('link lookup works without globalId; overlapping pages are deduplicated',async()=>{const pages=[];const api={getGroupLinkDetail:async()=>({enabled:1,link:'https://zalo.me/g/abc'}),getGroupLinkInfo:async({memberPage})=>{pages.push(memberPage);return {groupId:'123',hasMoreMember:memberPage<2,currentMems:memberPage===1?[{id:'456'}]:[{id:'456'},{id:'789'}]};}};const result=await collectGroupLinkMembers(api,'123',{});assert.deepEqual(pages,[1,2]);assert.deepEqual(result.members.map(m=>m.id),['456','789']);});
test('disabled links and mismatched groups never contribute member UIDs',async()=>{let called=false;const disabled=await collectGroupLinkMembers({getGroupLinkDetail:async()=>({enabled:0}),getGroupLinkInfo:async()=>{called=true;}},'123',{});assert.equal(disabled.reason,'link_disabled');assert.equal(called,false);const other=await collectGroupLinkMembers({getGroupLinkDetail:async()=>({enabled:1,link:'https://zalo.me/g/abc'}),getGroupLinkInfo:async()=>({groupId:'999',currentMems:[{id:'456'}]})},'123',{});assert.equal(other.members.length,0);assert.equal(other.errors.length,1);});
test('reminder responses combine accept and reject string UIDs and tolerate partial failure',async()=>{const api={getListReminder:async(options,grid,type)=>{assert.equal(grid,'123');assert.equal(type,1);return [{id:'r1',creatorId:'111'},{id:'r2'}];},getReminderResponses:async id=>{if(id==='r2')throw Error('denied');return {acceptMember:['222'],rejectMember:['333','222']};}};const result=await collectReminderMembers(api,'123');assert.deepEqual(result.uids,['111','222','333']);assert.equal(result.errors.length,1);});
test('related friends uses friendId -> groupId[] map, never treats group IDs as people',async()=>{const result=await collectRelatedFriends({getAllFriends:async()=>[{userId:'456'},{userId:'789'}],getRelatedFriendGroup:async()=>({groupRelateds:{'456':['123'],'789':['999']}})},'123');assert.deepEqual(result.uids,['456']);});

test('an enabled link returning an empty roster is reported as missing coverage',async()=>{const result=await collectGroupLinkMembers({getGroupLinkDetail:async()=>({enabled:1,link:'https://zalo.me/g/abc'}),getGroupLinkInfo:async()=>({groupId:'123',currentMems:[],hasMoreMember:0})},'123',{});assert.equal(result.reason,'empty_roster');assert.equal(result.pages,1);assert.equal(result.errors.length,0);});
test('upstream null errors retain their real code instead of displaying null',async()=>{const result=await collectReminderMembers({getListReminder:async()=>{const error=Error('null');error.code=-1;throw error;}},'123');assert.deepEqual(result.errors,['Zalo trả lỗi -1']);});

import {createRelatedFriendCollector,createReminderCollector} from './member-sources.mjs';
test('related-friend lookups are shared across groups and concurrent scans',async()=>{let calls=0;const collect=createRelatedFriendCollector();const api={getAllFriends:async()=>[{userId:'111'},{userId:'222'}],getRelatedFriendGroup:async()=>{calls++;return {groupRelateds:{'111':['333'],'222':['444']}};}};const [a,b]=await Promise.all([collect(api,'333'),collect(api,'444')]);assert.deepEqual(a.uids,['111']);assert.deepEqual(b.uids,['222']);assert.equal(calls,1);});
test('429 opens a cooldown rather than retrying for every group, and later recovers',async()=>{let calls=0,time=0;const collect=createRelatedFriendCollector({now:()=>time,cooldownMs:100});const api={getAllFriends:async()=>[{userId:'111'}],getRelatedFriendGroup:async()=>{calls++;if(calls===1){const error=Error('Request failed with status code 429');error.status=429;throw error;}return {groupRelateds:{'111':['333']}};}};assert.equal((await collect(api,'333')).reason,'rate_limited');time=50;await collect(api,'444');assert.equal(calls,1);time=101;assert.deepEqual((await collect(api,'333')).uids,['111']);assert.equal(calls,2);});
test('reminder -1 is reported but not requested repeatedly in its cooldown',async()=>{let calls=0,time=0;const collect=createReminderCollector({now:()=>time,cooldownMs:100});const api={getListReminder:async()=>{calls++;const error=Error('null');error.code=-1;throw error;}};await Promise.all([collect(api,'333'),collect(api,'333')]);assert.equal(calls,1);time=101;await collect(api,'333');assert.equal(calls,2);});

test('reminder -1 recovers respondents from the ordinary board without counting response totals as UIDs',async()=>{
 const calls=[];const error=Object.assign(Error('null'),{code:-1});
 const api={getListReminder:async(options)=>{assert.equal(options.count,20);throw error;},getListBoard:async(options,grid)=>{assert.equal(grid,'123');calls.push(options.page);return {items:[{boardType:1,data:{id:'r1',startTime:1,creatorId:'111',editorId:'222',responseMem:{acceptMember:45,rejectMember:6}}},{boardType:1,data:{id:'note',startTime:0,creatorId:'999'}},{boardType:3,data:{id:'poll',startTime:1,creatorId:'888'}}]};},getReminderResponses:async id=>{assert.equal(id,'r1');return {acceptMember:['333',{userId:'444'}],rejectMember:['333',{id:'555'}]};}};
 const result=await createReminderCollector()(api,'123');
 assert.deepEqual(calls,[1]);assert.deepEqual(result.uids,['111','222','333','444','555']);assert.deepEqual(result.errors,[]);assert.equal(result.listError,'Zalo trả lỗi -1');assert.equal(result.fallbackUsed,true);assert.equal(result.reminders,1);
});

test('complete supplied boards recover reminders without another board request',async()=>{
 const ids=[];const api={getListReminder:async()=>{throw Object.assign(Error('null'),{code:-1});},getListBoard:async()=>{throw Error('duplicate board call');},getReminderResponses:async id=>{ids.push(id);return {acceptMember:['222'],rejectMember:[]};}};
 const result=await createReminderCollector()(api,'123',{boardComplete:true,boardItems:[{boardType:1,data:{topicId:'r1',groupId:'123',startTime:123,creatorId:'111'}},{boardType:1,data:{id:'other',groupId:'999',startTime:123,creatorId:'999'}}]});
 assert.deepEqual(ids,['r1']);assert.deepEqual(result.uids,['111','222']);assert.deepEqual(result.errors,[]);assert.equal(result.fallbackPages,0);
});

test('a failed board fallback preserves partial reminder UIDs and coverage errors',async()=>{
 const api={getListReminder:async()=>{throw Object.assign(Error('null'),{code:-1});},getListBoard:async()=>{throw Error('board unavailable');},getReminderResponses:async()=>({acceptMember:['222'],rejectMember:[]})};
 const result=await createReminderCollector()(api,'123',{boardItems:[{boardType:1,data:{id:'r1',startTime:1,creatorId:'111'}}]});
 assert.deepEqual(result.uids,['111','222']);assert.deepEqual(result.errors,['Zalo trả lỗi -1','board unavailable']);
});

test('new supplied board evidence is not hidden by an earlier reminder cooldown',async()=>{
 let responses=0;const api={getListReminder:async()=>{throw Object.assign(Error('null'),{code:-1});},getReminderResponses:async()=>{responses++;return {acceptMember:['222'],rejectMember:[]};}};
 const collect=createReminderCollector();assert.deepEqual((await collect(api,'123')).uids,[]);
 const result=await collect(api,'123',{boardComplete:true,boardItems:[{boardType:1,data:{id:'r1',startTime:1,creatorId:'111'}}]});
 assert.deepEqual(result.uids,['111','222']);assert.deepEqual(result.errors,[]);assert.equal(responses,1);
});

test('rate limits do not trigger a second endpoint request',async()=>{
 let boards=0;const api={getListReminder:async()=>{throw Object.assign(Error('Too many requests'),{status:429});},getListBoard:async()=>{boards++;return {items:[]};}};
 const result=await createReminderCollector()(api,'123');assert.equal(boards,0);assert.equal(result.fallbackUsed,false);assert.equal(result.errors.length,1);
});

test('respondent counters in place of UID arrays report missing coverage',async()=>{
 const api={getListReminder:async()=>[{id:'r1',creatorId:'111'}],getReminderResponses:async()=>({acceptMember:12,rejectMember:3})};
 const result=await createReminderCollector()(api,'123');assert.deepEqual(result.uids,['111']);assert.deepEqual(result.errors,['Zalo trả danh sách phản hồi nhắc hẹn không đúng định dạng.']);
});
