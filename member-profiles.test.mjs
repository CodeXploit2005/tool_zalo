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
