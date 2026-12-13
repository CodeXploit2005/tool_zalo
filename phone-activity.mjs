import {extractIdsFromMessage,normalizeUid} from './member-activity.mjs';
export function collectPhoneActivity(conversations,{accountUid,fromMs,days,groupType=1}={}){
 const rows=new Map(),groups={},unresolved={conversations:0,messages:0};
 for(const conversation of conversations||[]){
  if(conversation.type!==groupType)continue;
  const grid=normalizeUid(String(conversation.threadId||'').replace(/^g/,''));
  if(!grid){unresolved.conversations++;unresolved.messages+=(conversation.messages||[]).length;continue;}
  const summary=groups[grid]||={messages:0,uniqueUids:0,unresolvedSenderMessages:0,oldestTs:null,newestTs:null,messageTypes:{}};
  for(const message of conversation.messages||[]){
   summary.messages++;const sender=normalizeUid(message.uidFrom);
   if(!sender)summary.unresolvedSenderMessages++;
   const type=String(message.msgType??'unknown');summary.messageTypes[type]=(summary.messageTypes[type]||0)+1;
   const ts=Number(message.ts);if(Number.isFinite(ts)&&ts>0){summary.oldestTs=summary.oldestTs===null?ts:Math.min(summary.oldestTs,ts);summary.newestTs=summary.newestTs===null?ts:Math.max(summary.newestTs,ts);}
   const names=new Map(),uids=new Set();extractIdsFromMessage(message,names,uids);
   for(const uid of uids){
    const key=`${grid}_${uid}`,previous=rows.get(key);
    rows.set(key,{...previous,uid,accountUid:String(accountUid),groupId:grid,groupName:grid,name:names.get(uid)||previous?.name||'',zaloName:names.get(uid)||previous?.zaloName||'',isAdmin:false,fromChat:uid===sender||Boolean(previous?.fromChat),lastSeen:'Đồng bộ ĐT'});
   }
  }
 }
 for(const [grid,summary] of Object.entries(groups))summary.uniqueUids=[...rows.values()].filter(row=>row.groupId===grid).length;
 return {rows,report:{accountUid:String(accountUid),fromMs,days,groups,unresolved,completedAt:new Date().toISOString()}};
}
