import test from 'node:test';
import assert from 'node:assert/strict';
import { reactionEvidence } from './reaction-evidence.mjs';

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
