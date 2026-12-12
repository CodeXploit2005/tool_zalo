import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshotSignature, normalizeRow, collectSnapshot} from './exporter.mjs';
import {parseWebReactions} from '../web-reaction-import.mjs';

const snapshot = (uid, rows, coverage = {localStorageRows:0,indexedDbRows:rows.length,indexedDbSupported:true,truncated:false,errors:[]}, exportedAt = '2026-12-13T00:00:00.000Z') => ({
    format:'zalo-web-activity/v1',accountUid:uid,exportedAt,groups:[],reactions:rows,coverage,
});
const row = (actors) => ({idTo:'g123',msgType:'chat.reaction',rMsgId:'456',lastUpdate:7,reactions:actors});

test('snapshot signature notices IndexedDB actor changes when localStorage is unchanged',()=>{
    const before = snapshot('111',[row({'222':{'5':1}})]);
    const afterPhoneSync = snapshot('111',[row({'222':{'5':1},'333':{'5':1}})],undefined,'2026-12-13T00:00:20.000Z');
    assert.notEqual(snapshotSignature(before),snapshotSignature(afterPhoneSync));
});

test('snapshot signature ignores export time and row/object iteration order',()=>{
    const first = snapshot('111',[row({'222':{'5':1},'333':{'3':2}})]);
    const second = snapshot('111',[row({'333':{'3':2},'222':{'5':1}})],undefined,'2026-12-13T00:00:20.000Z');
    assert.equal(snapshotSignature(first),snapshotSignature(second));
});

test('snapshot signature includes coverage so a newly completed sync is reconsidered',()=>{
    const partial = snapshot('111',[row({'222':{'5':1}})],{localStorageRows:0,indexedDbRows:1,indexedDbSupported:true,truncated:true,errors:['read timed out']});
    const complete = snapshot('111',[row({'222':{'5':1}})],{localStorageRows:0,indexedDbRows:1,indexedDbSupported:true,truncated:false,errors:[]});
    assert.notEqual(snapshotSignature(partial),snapshotSignature(complete));
});

test('official IndexedDB snowflake padding decodes only message IDs and preserves native actor evidence',()=>{
    const actor='897231905428808355';
    const source={...row({[actor]:{'5':2}}),rMsgId:'456'.padStart(24,'#')};
    assert.equal(normalizeRow(source),null,'padding is a storage encoding, not a general UID format');
    const decoded=normalizeRow(source,{stored:true});
    assert.equal(decoded.rMsgId,'456');
    const [group]=parseWebReactions([decoded]);
    assert.deepEqual(group.members.map(member=>member.uid),[actor]);
    assert.deepEqual(group.members[0].reactionMessageIds,['456']);
    assert.equal(normalizeRow({...source,rMsgId:'##456'},{stored:true}),null);
    assert.equal(normalizeRow({...source,rMsgId:897231905428808355},{stored:true}),null);
    const invalidActors=normalizeRow({...source,reactions:{'#222':{'5':1},'333':{'5':0},'444':{'5':'12'}}},{stored:true});
    assert.equal(parseWebReactions([invalidActors])[0].members.length,0);
});

test('official saturated counters retain their actual actor without turning counts into UIDs',()=>{
    const decoded=normalizeRow(row({'222':{'5':'9k+'},'333':{'5':'999'},'444':{'5':-1}}));
    assert.deepEqual(parseWebReactions([decoded])[0].members.map(member=>member.uid),['222']);
});

test('snapshot reads encoded IDB rows from the correct account and imports its native actors',async()=>{
    const values={sh_z_recentuid:'222',sh_user_ids:'["111","222"]'};
    const opened=[];
    const indexedDB={
        databases:async()=>[{name:'r_db_111'},{name:'r_db_222'}],
        open(name){
            opened.push(name);
            const request={};
            queueMicrotask(()=>{
                request.result={objectStoreNames:['reaction'],close(){},transaction(){
                    const tx={objectStore(){return {openCursor(){
                        const cursor={};
                        queueMicrotask(()=>{
                            cursor.result={value:{...row({'897231905428808355':{'5':2}}),rMsgId:'456'.padStart(24,'#')},continue(){
                                queueMicrotask(()=>{cursor.result=null;cursor.onsuccess();tx.oncomplete();});
                            }};
                            cursor.onsuccess();
                        });
                        return cursor;
                    }}}};
                    return tx;
                }};
                request.onsuccess();
            });
            return request;
        },
    };
    const result=await collectSnapshot({storage:{getItem:key=>values[key]||null},indexedDB});
    assert.deepEqual(opened,['r_db_222']);
    assert.equal(result.coverage.indexedDbRows,1);
    assert.equal(result.coverage.indexedDbSupported,true);
    assert.deepEqual(result.coverage.errors,[]);
    assert.equal(result.reactions[0].rMsgId,'456');
    assert.deepEqual(parseWebReactions(result)[0].members.map(member=>member.uid),['897231905428808355']);
});
