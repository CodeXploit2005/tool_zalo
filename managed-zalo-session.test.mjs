import test from 'node:test';
import assert from 'node:assert/strict';
import {ManagedZaloSession} from './managed-zalo-session.mjs';
const snapshot=(accountUid='111',actors={'222':{'5':2}})=>({format:'zalo-web-activity/v1',accountUid,exportedAt:new Date().toISOString(),groups:[],coverage:{},reactions:[{msgType:'chat.reaction',idTo:'g333',rMsgId:'444',lastUpdate:1,reactions:actors}]});
test('login state transitions to verified account import with per-group real actor counts and deduplicates unchanged reads',async t=>{
    let result={waiting:true,qrDataUrl:'data:image/png;base64,fixture'},imports=0,closed=0,opens=0;
    const session=new ManagedZaloSession({directory:import.meta.dirname,accountUid:'111',openBrowser:async()=>{opens++;return {inspect:async()=>result,close:async()=>{closed++;}};},save:()=>{imports++;}});
    t.after(()=>session.stop());
    assert.equal((await session.start()).status,'waiting_login');
    assert.equal(session.snapshot().active,true);
    result={snapshot:snapshot()};
    let state=await session.capture();
    assert.equal(state.status,'connected');assert.equal(state.qrDataUrl,null);
    assert.equal(state.reactorUids,1);assert.deepEqual(state.groups,[{grid:'333',reactorUids:1,messages:1}]);
    await session.capture();assert.equal(imports,1);
    result={snapshot:snapshot('111',{'555':{'5':1}})};
    await session.capture();assert.equal(imports,2);
    await session.stop();assert.equal(closed,1);assert.equal(session.snapshot().active,false);
    await session.start();assert.equal(opens,2);assert.equal(imports,3,'Reopening imports even the same snapshot so saved data can be restored');
});
test('wrong account never writes data and closes only the dedicated browser',async()=>{
    let imported=0,closed=0;
    const session=new ManagedZaloSession({directory:import.meta.dirname,accountUid:'111',openBrowser:async()=>({inspect:async()=>({snapshot:snapshot('999')}),close:async()=>{closed++;}}),save:()=>{imported++;}});
    const result=await session.start();assert.equal(result.status,'error');assert.match(result.message,/khác tài khoản/);assert.equal(imported,0);assert.equal(closed,1);assert.equal(result.active,false);
});
test('concurrent starts coalesce and closing during startup cannot reopen or import',async()=>{
    let release,opened=0,closed=0;
    const session=new ManagedZaloSession({directory:import.meta.dirname,accountUid:'111',openBrowser:async()=>{opened++;await new Promise(resolve=>{release=resolve;});return {inspect:async()=>({snapshot:snapshot()}),close:async()=>{closed++;}};},save:()=>{throw Error('must not import');}});
    const a=session.start(),b=session.start();assert.equal(opened,1);await session.stop();release();await Promise.all([a,b]);assert.equal(closed,1);assert.equal(session.snapshot().active,false);
});
