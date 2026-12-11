import { normalizeUid } from './member-activity.mjs';
export async function resolveMemberProfiles(api, ids) {
 const profiles={}, errors=[];
 const uids=[...new Set(ids.map(normalizeUid).filter(Boolean))];
 for(let i=0;i<uids.length;i+=40){
  const chunk=uids.slice(i,i+40);let found={};
  try { found=(await api.getGroupMembersInfo(chunk))?.profiles || {}; } catch(error){errors.push(error.message || String(error));}
  const missing=chunk.filter(uid=>!found[uid]&&!found[`${uid}_0`]);
  if(missing.length) try {const extra=(await api.getUserInfo(missing))?.changed_profiles || {};found={...found,...extra};} catch(error){errors.push(error.message || String(error));}
  for(const uid of chunk){const p=found[uid]||found[`${uid}_0`];if(!p)continue;
   // Never match by display name or a different UID in a returned profile.
   if(p.userId && String(p.userId)!==uid)continue;
   if(p.id && String(p.id).replace(/_0$/,'')!==uid)continue;
   const avatar=typeof p.avatar==='string'&&/^https:\/\//i.test(p.avatar)?p.avatar:'';
   const name=p.displayName||p.zaloName||'';
   if(name||avatar)profiles[uid]={name,zaloName:p.zaloName||name,avatar};
  }
  if(i+40<uids.length)await new Promise(resolve=>setTimeout(resolve,120));
 }
 return {profiles,errors};
}
