import { isUpstreamRateLimit } from './upstream-rate-limit.mjs';
import {normalizeUid} from './member-activity.mjs';
function sourceError(error){const message=error?.message;return message&&message!=='null'?String(message)+(error.code!=null?` (mã ${error.code})`:''):error?.code!=null?`Zalo trả lỗi ${error.code}`:'Zalo không trả dữ liệu cho nguồn này.';}
export async function collectGroupLinkMembers(api,grid,group,{maxPages=20}={}){
 const result={members:[],pages:0,errors:[],reason:null};let link;
 try{
  if(typeof api.getGroupLinkDetail==='function'){
   const detail=await api.getGroupLinkDetail(grid);
   if(Number(detail?.enabled)!==1){result.reason='link_disabled';return result;}
   link=detail.link;
  }else if(group.globalId)link=`https://zalo.me/g/${group.globalId}`;
  if(!link){result.reason='link_unavailable';return result;}
  const seen=new Set();
  for(let page=1;page<=maxPages;page++){
   const response=await api.getGroupLinkInfo({link,memberPage:page});result.pages++;
   if(response.groupId&&String(response.groupId)!==String(grid)){result.errors.push('Link trả về nhóm khác; đã bỏ dữ liệu.');break;}
   let added=0;
   for(const member of response.currentMems||[]){const uid=normalizeUid(member.id);if(!uid||seen.has(uid))continue;seen.add(uid);added++;result.members.push({...member,id:uid});}
   if(!response.hasMoreMember||!added)break;
   if(page===maxPages)result.reason='page_limit';
  }
  if(!result.members.length && !result.errors.length)result.reason='empty_roster';
 }catch(error){result.reason='link_error';result.errors.push(sourceError(error));}
 return result;
}
// The web client also reads reminders from the ordinary board list: boardType 1
// with startTime > 0. This endpoint remains useful when listReminder returns -1.
function boardReminders(items){
 return (items||[]).filter(item=>Number(item?.boardType)===1&&Number(item?.data?.startTime)>0).map(item=>item.data);
}
function reminderId(reminder){return String(reminder?.id||reminder?.reminderId||reminder?.topicId||'');}
function inlineResponses(reminder){
 // responseMem contains COUNTS on the wire. Only arrays identify respondents.
 const source=reminder?.listRespMem||reminder?.responseMem||{};
 return {acceptMember:Array.isArray(source.acceptMember)?source.acceptMember:[],rejectMember:Array.isArray(source.rejectMember)?source.rejectMember:[]};
}
async function readReminderMembers(api,grid,{maxPages=5,pageSize=20,boardItems,boardComplete=false}={}){
 const result={uids:[],errors:[],pages:0,fallbackUsed:false,fallbackPages:0,listError:null,reminders:0};
 const ids=new Set(),seen=new Set();
 const add=raw=>{const uid=normalizeUid(raw?.userId||raw?.uid||raw?.id||raw);if(uid)ids.add(uid);};
 const read=async reminders=>{
  let added=0;
  for(const reminder of reminders){
   if(reminder?.groupId&&String(reminder.groupId)!==String(grid))continue;
   add(reminder?.creatorId||reminder?.creatorUid);add(reminder?.editorId);
   const inline=inlineResponses(reminder);for(const uid of [...inline.acceptMember,...inline.rejectMember])add(uid);
   const id=reminderId(reminder);if(!id||seen.has(id))continue;seen.add(id);added++;
   try{
    const response=await api.getReminderResponses(id);
    if(!response||!Array.isArray(response.acceptMember)||!Array.isArray(response.rejectMember))throw Error('Zalo trả danh sách phản hồi nhắc hẹn không đúng định dạng.');
    for(const key of ['acceptMember','rejectMember'])if(Array.isArray(response?.[key]))for(const uid of response[key])add(uid);
   }catch(error){result.errors.push(sourceError(error));}
  }
  result.reminders=seen.size;return added;
 };
 let listError;
 try{
  for(let page=1;page<=maxPages;page++){
   const reminders=await api.getListReminder({page,count:pageSize},grid,1);result.pages++;
   if(!Array.isArray(reminders))throw Error('Zalo trả danh sách nhắc hẹn không đúng định dạng.');
   const added=await read(reminders);
   if(reminders.length<pageSize)break;
   if(!added)throw Error('Zalo lặp lại trang nhắc hẹn; danh sách có thể còn thiếu.');
   if(page===maxPages)throw Error('Đã chạm giới hạn phân trang nhắc hẹn; danh sách có thể còn thiếu.');
  }
 }catch(error){listError=error;result.listError=sourceError(error);}
 // Keep any already supplied board evidence, even when the dedicated list works.
 if(Array.isArray(boardItems))await read(boardReminders(boardItems));
 if(listError&&!isSourceRateLimit(listError)){
  result.fallbackUsed=true;
  let complete=Array.isArray(boardItems)&&boardComplete;
  try{
   if(!complete&&typeof api.getListBoard==='function'){
    for(let page=1;page<=maxPages;page++){
     const response=await api.getListBoard({page,count:pageSize},grid);result.fallbackPages++;
     if(!Array.isArray(response?.items))throw Error('Zalo trả bảng tin không đúng định dạng.');
     const items=response.items;await read(boardReminders(items));
     if(items.length<pageSize){complete=true;break;}
    }
   }
  }catch(error){result.errors.push(sourceError(error));}
  if(!complete)result.errors.unshift(result.listError);
 }else if(listError)result.errors.unshift(result.listError);
 result.errors=[...new Set(result.errors)];result.uids=[...ids];return result;
}
// A relation lookup describes all queried friends, not just one selected group.
// Reuse it across group scans and coalesce simultaneous consumers.
export function createRelatedFriendCollector({now=Date.now,ttlMs=600000,cooldownMs=300000}={}){
 const caches=new WeakMap();
 return async function collect(api,grid,{maxFriends=200}={}){
  let entry=caches.get(api);
  if(!entry || entry.expiresAt<=now()){
   entry={expiresAt:Infinity,promise:null};caches.set(api,entry);
   entry.promise=(async()=>{
    const result={relations:{},errors:[],reason:null,retryAt:null,truncated:false};
    try{
     const friends=await api.getAllFriends();
     if(!Array.isArray(friends))throw Error('Danh sách bạn bè không đúng định dạng.');
     const all=[...new Set(friends.map(f=>normalizeUid(f.userId||f.id)).filter(Boolean))];
     const ids=all.slice(0,maxFriends);result.truncated=ids.length<all.length;
     for(let i=0;i<ids.length;i+=30){
      const chunk=ids.slice(i,i+30),response=await api.getRelatedFriendGroup(chunk);
      for(const uid of chunk){const groups=response?.groupRelateds?.[uid];if(Array.isArray(groups))result.relations[uid]=groups.map(String);}
     }
    }catch(error){result.errors.push(sourceError(error));if(isSourceRateLimit(error)){result.reason='rate_limited';result.retryAt=new Date(now()+cooldownMs).toISOString();}}
    entry.expiresAt=now()+(result.errors.length?cooldownMs:ttlMs);
    return result;
   })();
  }
  const result=await entry.promise;
  return {uids:Object.entries(result.relations).filter(([,groups])=>groups.includes(String(grid))).map(([uid])=>uid),errors:result.errors,reason:result.reason,retryAt:result.retryAt,truncated:result.truncated};
 };
}
export function isSourceRateLimit(error){return isUpstreamRateLimit(error);}
export function createReminderCollector({now=Date.now,ttlMs=120000,cooldownMs=300000}={}){
 const accounts=new WeakMap();
 return async function collect(api,grid,options={}){
  let cache=accounts.get(api);if(!cache){cache=new Map();accounts.set(api,cache);}
  const boardKey=Array.isArray(options.boardItems)?JSON.stringify([!!options.boardComplete,boardReminders(options.boardItems).map(reminder=>[reminderId(reminder),reminder.creatorId,reminder.editorId,inlineResponses(reminder)])]):'';
  const key=String(grid)+':'+(options.maxPages||5)+':'+(options.pageSize||20)+':'+boardKey;let entry=cache.get(key);
  if(!entry||entry.expiresAt<=now()){
   entry={expiresAt:Infinity,promise:null};cache.set(key,entry);
   entry.promise=readReminderMembers(api,grid,options).then(result=>{entry.expiresAt=now()+(result.errors.length?cooldownMs:ttlMs);return result;});
  }
  return entry.promise;
 };
}
export const collectReminderMembers=createReminderCollector();
export const collectRelatedFriends=createRelatedFriendCollector();
