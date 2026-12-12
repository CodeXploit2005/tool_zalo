import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveMemberProfiles} from './member-profiles.mjs';
test('profiles resolve UID and UID_0 keys, fallback only missing IDs, preserve long UID',async()=>{
 const calls=[];const result=await resolveMemberProfiles({getGroupMembersInfo:async ids=>({profiles:{'123_0':{id:'123',displayName:'A',avatar:'https://example.org/a.jpg'}}}),getUserInfo:async ids=>{calls.push(ids);return {changed_profiles:{'987654321098765432_0':{userId:'987654321098765432',displayName:'B',avatar:'https://example.org/b.jpg'}}};}},['123','987654321098765432','123']);
 assert.deepEqual(calls,[['987654321098765432']]);assert.equal(result.profiles['123'].name,'A');assert.equal(result.profiles['987654321098765432'].name,'B');
});
test('errors and withheld profiles never create invented names or avatars',async()=>{
 const result=await resolveMemberProfiles({getGroupMembersInfo:async()=>{throw Error('denied');},getUserInfo:async()=>({changed_profiles:{'123':{userId:'999',displayName:'Wrong person'},'456':{displayName:'C',avatar:'javascript:bad'}}})},['123','456']);
 assert.equal(result.profiles['123'],undefined);assert.equal(result.profiles['456'].avatar,'');assert.equal(result.errors.length,1);
});

import {createMemberProfileResolver} from './member-profiles.mjs';
test('221 stops profile batches/fallback and keeps a cooldown instead of hammering another endpoint',async()=>{let calls=0,fallback=0,time=0;const resolve=createMemberProfileResolver({now:()=>time,cooldownMs:100});const api={getGroupMembersInfo:async()=>{calls++;const e=Error('Vượt quá số request cho phép');e.code=221;throw e;},getUserInfo:async()=>{fallback++;return {};}};const result=await resolve(api,Array.from({length:81},(_,i)=>String(i+1)));assert.equal(calls,1);assert.equal(fallback,0);assert.match(result.errors[0],/221/);time=50;await resolve(api,['111']);assert.equal(calls,1);time=101;await resolve(api,['111']);assert.equal(calls,2);});
test('overlapping profile lookups reuse verified cache and manual refresh remains explicit',async()=>{let calls=0;const resolve=createMemberProfileResolver();const api={getGroupMembersInfo:async ids=>{calls++;return {profiles:Object.fromEntries(ids.map(id=>[id,{id,displayName:'Name '+id,avatar:'https://example.org/'+id}]))};}};await Promise.all([resolve(api,['111']),resolve(api,['111','222'])]);assert.equal(calls,2);await resolve(api,['111','222']);assert.equal(calls,2);await resolve(api,['111'],{force:true});assert.equal(calls,3);});
