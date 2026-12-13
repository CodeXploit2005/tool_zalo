import test from 'node:test';
import assert from 'node:assert/strict';
import { reactionEvidence, addUniqueMember, mergeActivity } from './reaction-evidence.mjs';
import { parseWebReactions } from './web-reaction-import.mjs';

test('history and live events retain Haha, hearts and one copy of each target', () => {
    const rx = event();
    const heart = reactionEvidence(rx);
    rx.data.content.rType = 0;
    rx.data.content = JSON.stringify(rx.data.content);
    const haha = reactionEvidence(rx);
    const merged = mergeActivity(mergeActivity(heart, haha), heart);
    assert.deepEqual(merged.reactionTypes, [5, 0]);
    assert.deepEqual(merged.reactionMessageIds, ['999']);
});

test('one long UID retains chat and distinct reactions across groups and duplicate snapshots', () => {
    const uid = '897231905428808355';
    const [group] = parseWebReactions([{msgType:'chat.reaction',idTo:'g123',rMsgId:'789',reactions:{[uid]:{0:1,3:2,5:9,32:0}}}]);
    const members = new Map();
    addUniqueMember(members, {uid, groupName:'A', fromChat:true});
    for (let i=0; i<2; i++) addUniqueMember(members, group.members[0]);
    assert.equal(members.size, 1);
    const result = members.get(uid);
    assert.ok(result.fromChat && result.fromReaction);
    assert.deepEqual(result.reactionTypes, [0,3,5]);
    assert.deepEqual(result.reactionMessageIds, ['789']);
    assert.equal(result.groupName, 'A · 123');
});

const event = () => ({isGroup:true,threadId:'456',data:{uidFrom:'897231905428808355',msgId:'123',content:{rType:5,rMsg:[{gMsgID:'999',cMsgID:'888'}]}}});
test('reaction proof records only the actor and server target IDs, ignoring referenced people and counts',()=>{
    const input=event();
    input.data.mentions=[{uid:'777'}];
    input.data.quote={ownerId:'666'};
    input.data.content.members=['555'];
    input.data.content.count=42;
    const result=reactionEvidence(input);
    assert.equal(result.uid,'897231905428808355');
    assert.equal(result.grid,'456');
    assert.deepEqual(result.reactionMessageIds,['999']);
    assert.equal(result.reactionEventId,'123');
});
test('old replay string content works; removed reactions, malformed identities and personal events are excluded',()=>{
    const input=event();
    input.data.content=JSON.stringify(input.data.content);
    assert.ok(reactionEvidence(input));
    assert.equal(reactionEvidence({...input,isGroup:false}),null);
    for(const rType of [-1,0,'5',null])assert.equal(reactionEvidence({...event(),data:{...event().data,content:{rType}}}),null);
    for(const uidFrom of ['0','#123','bad',897231905428808355])assert.equal(reactionEvidence({...event(),data:{...event().data,uidFrom}}),null);
});
test('a genuine actor survives missing server target ID without treating a client ID as a UID',()=>{
    const input=event();input.data.content.rMsg=[{gMsgID:'0',cMsgID:'999'}];
    const result=reactionEvidence(input);
    assert.equal(result.uid,input.data.uidFrom);
    assert.deepEqual(result.reactionMessageIds,[]);
});
