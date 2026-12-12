import {normalizeUid} from './member-activity.mjs';
import {isUpstreamRateLimit,profileRateLimitMessage} from './upstream-rate-limit.mjs';
export function createMemberProfileResolver({now=Date.now,cacheMs=7200000,cooldownMs=900000}={}){
 const accounts=new WeakMap();
 return async function resolve(api,ids,{force=false}={}){
  let state=accounts.get(api);if(!state){state={cache:new Map(),blockedUntil:0,tail:Promise.resolve()};accounts.set(api,state);}
  const work=state.tail.then(async()=>{
   const profiles={},errors=[],uids=[...new Set(ids.map(normalizeUid).filter(Boolean))];
   const pending=[];
   for(const uid of uids){const cached=state.cache.get(uid);if(cached&&now()-cached.at<cacheMs){profiles[uid]=cached.profile;if(!force)continue;}pending.push(uid);}
   if(pending.length&&state.blockedUntil>now())return {profiles,errors:['Nguồn hồ sơ đang tạm nghỉ sau giới hạn của Zalo; giữ tên/ảnh đã lưu.'],retryAt:state.blockedUntil};
   for(let i=0;i<pending.length;i+=40){
    const chunk=pending.slice(i,i+40);let found={},limited=false;
    try{found=(await api.getGroupMembersInfo(chunk))?.profiles||{};}
    catch(error){if(isUpstreamRateLimit(error)){state.blockedUntil=now()+cooldownMs;errors.push(profileRateLimitMessage(error));limited=true;}else errors.push(error.message||String(error));}
    if(limited)break;
    const missing=chunk.filter(uid=>!found[uid]&&!found[`${uid}_0`]);
    if(missing.length)try{const extra=(await api.getUserInfo(missing))?.changed_profiles||{};found={...found,...extra};}
    catch(error){if(isUpstreamRateLimit(error)){state.blockedUntil=now()+cooldownMs;errors.push(profileRateLimitMessage(error));limited=true;}else errors.push(error.message||String(error));}
    for(const uid of chunk){const p=found[uid]||found[`${uid}_0`];if(!p)continue;
     if(p.userId&&String(p.userId)!==uid)continue;if(p.id&&String(p.id).replace(/_0$/,'')!==uid)continue;
     const avatar=typeof p.avatar==='string'&&/^https:\/\//i.test(p.avatar)?p.avatar:'',name=p.displayName||p.zaloName||'';
     if(name||avatar){const profile={name,zaloName:p.zaloName||name,avatar};profiles[uid]=profile;state.cache.set(uid,{at:now(),profile});}
    }
    if(limited)break;
   }
   return {profiles,errors,retryAt:state.blockedUntil||undefined};
  });
  state.tail=work.catch(()=>{});return work;
 };
}
export const resolveMemberProfiles=createMemberProfileResolver();
