import { isUpstreamRateLimit } from './upstream-rate-limit.mjs';
// One sequential read queue per Zalo account across workspaces in this process.
// This is an application pacing policy, not a guaranteed Zalo rate limit.
const queues=new Map(),wrappers=new WeakMap();
const reads=new Set(['decryptGlobalID','fetchAccountInfo','getAllGroups','getGroupInfo','getGroupLinkDetail','getGroupLinkInfo','getListBoard','getPollDetail','getListReminder','getReminderResponses','getCloudMessage','getGroupMembersInfo','getUserInfo','getAllFriends','getRelatedFriendGroup','getPendingGroupMembers']);
export function createReadQueue({spacingMs=350,now=Date.now,wait=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 let tail=Promise.resolve(),lastStart=-Infinity;
 return function enqueue(task){const result=tail.then(async()=>{const delay=spacingMs-(now()-lastStart);if(delay>0)await wait(delay);lastStart=now();return task();});tail=result.catch(()=>{});return result;};
}
export function enqueueAccountRead(uid,task){
 const key=String(uid);if(!queues.has(key))queues.set(key,{enqueue:createReadQueue(),blocked:new Map(),starts:new Map()});return queues.get(key).enqueue(task);
}
export function pacedAccountApi(api,uid){
 if(wrappers.has(api))return wrappers.get(api);
 const key=String(uid);if(!queues.has(key))queues.set(key,{enqueue:createReadQueue(),blocked:new Map(),starts:new Map()});const state=queues.get(key),enqueue=state.enqueue,functions=new Map();
 const wrapper=new Proxy(api,{get(target,name){
  const value=Reflect.get(target,name,target);if(typeof value!=='function'||!reads.has(name))return value;
  if(!functions.has(name))functions.set(name,(...args)=>enqueue(async()=>{
   const blocked=state.blocked.get(name);const blockedUntil=blocked?.until||0;
   if(Date.now()<blockedUntil){const error=Error(Number(blocked?.code)===221?'Nguồn đang tạm nghỉ sau giới hạn 221.':'Nguồn đang tạm nghỉ sau giới hạn tốc độ 429.');error.status=429;error.code=blocked?.code;error.retryAt=blockedUntil;throw error;}
   if(name==='getRelatedFriendGroup'){
    const delay=1500-(Date.now()-(state.starts.get(name)||0));if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay));
   }
   state.starts.set(name,Date.now());
   try{return await value.apply(target,args);}
   catch(error){
    if(isUpstreamRateLimit(error)){
     const until=Math.max(Number(error.retryAt)||0,Date.now()+(Number(error.code)===221?900000:300000));
     state.blocked.set(name,{until,code:error.code});
     error.retryAt=until;
    }
    throw error;
   }
  }));return functions.get(name);
 }});
 wrappers.set(api,wrapper);wrappers.set(wrapper,wrapper);return wrapper;
}
