/** @template {{grid:string, ownerUid?:string, activityUpdatedAt?:string, hasSavedActivity?:boolean, hasImportedReactions?:boolean}} T
 * @param {T[]} live @param {T[]} saved
 * @param {{allowSavedOnly?:boolean}} [options]
 * @returns {T[]}
 */
export function mergeGroupActivity(live,saved,{allowSavedOnly=false}={}){
 const previousByGrid=new Map();
 for(const group of saved){const rows=previousByGrid.get(group.grid)||[];rows.push(group);previousByGrid.set(group.grid,rows);}
 const result=live.map(group=>{
  const candidates=previousByGrid.get(group.grid)||[];
  const old=(group.ownerUid?candidates.find(item=>item.ownerUid===group.ownerUid):undefined)
   ||candidates.find(item=>!item.ownerUid||!group.ownerUid);
  return old?{...old,...group,activityUpdatedAt:[old.activityUpdatedAt,group.activityUpdatedAt].filter(Boolean).sort().at(-1),hasSavedActivity:old.hasSavedActivity||group.hasSavedActivity,hasImportedReactions:old.hasImportedReactions||group.hasImportedReactions}:group;
 });
 if(allowSavedOnly){const seen=new Set(live.map(group=>group.grid));for(const group of saved)if(!seen.has(group.grid)){result.push(group);seen.add(group.grid);}}
 return result;
}
