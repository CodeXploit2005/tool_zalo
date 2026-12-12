import fs from 'node:fs';import path from 'node:path';import {accountActivityPath} from './activity-account-store.mjs';
export function saveGroupMembership(directory,uid,response){
 const map=response?.gridVerMap;
 if(!map||typeof map!=='object'||Array.isArray(map))throw Error('Zalo không trả danh sách nhóm đầy đủ; giữ nguyên trạng thái trước.');
 const grids=Object.keys(map);if(grids.some(id=>!/^\d+$/.test(id)))throw Error('Danh sách nhóm có ID không hợp lệ.');
 const target=path.join(accountActivityPath(directory,uid),'group_membership.json');fs.mkdirSync(path.dirname(target),{recursive:true});
 const snapshot={accountUid:String(uid),grids,checkedAt:new Date().toISOString(),version:response.version||null};
 fs.writeFileSync(target+'.tmp',JSON.stringify(snapshot));fs.renameSync(target+'.tmp',target);return snapshot;
}
export function readGroupMembership(directory,uid){
 try{const data=JSON.parse(fs.readFileSync(path.join(accountActivityPath(directory,uid),'group_membership.json'),'utf8'));return data.accountUid===String(uid)&&Array.isArray(data.grids)?data:null;}catch{return null;}
}
export function filterCurrentSavedGroups(directory,uid,groups){
 const snapshot=readGroupMembership(directory,uid);if(!snapshot)return groups;
 const joined=new Set(snapshot.grids);return Object.fromEntries(Object.entries(groups).filter(([grid])=>joined.has(grid)));
}
