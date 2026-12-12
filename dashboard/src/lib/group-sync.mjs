/** @template {{grid:string, ownerUid?:string, activityUpdatedAt?:string, hasSavedActivity?:boolean, hasImportedReactions?:boolean}} T
 * @param {T[]} live @param {T[]} saved
 * @param {{allowSavedOnly?:boolean}} [options]
 * @returns {T[]}
 */
export function mergeGroupActivity(live,saved,{allowSavedOnly=false}={}){
 const previous=new Map(saved.map(group=>[group.grid,group]));
 const result=live.map(group=>{const old=previous.get(group.grid);return old&&(!old.ownerUid||!group.ownerUid||old.ownerUid===group.ownerUid)?{...old,...group, activityUpdatedAt:[old.activityUpdatedAt,group.activityUpdatedAt].filter(Boolean).sort().at(-1), hasSavedActivity:old.hasSavedActivity||group.hasSavedActivity, hasImportedReactions:old.hasImportedReactions||group.hasImportedReactions}:group;});
 if(allowSavedOnly){const seen=new Set(live.map(group=>group.grid));for(const group of saved)if(!seen.has(group.grid))result.push(group);}
 return result;
}
