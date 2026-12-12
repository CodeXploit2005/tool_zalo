import initSqlJs from 'sql.js';
import JSONBigFactory from 'json-bigint';
import {normalizeUid} from './member-activity.mjs';
import {parseWebReactions} from './web-reaction-import.mjs';
const JSONBig=JSONBigFactory({storeAsString:true});
let sqlReady;
const quote=name=>'"'+name.replaceAll('"','""')+'"';
export function parseZdbJson(value){
 if(value instanceof Uint8Array)value=Buffer.from(value).toString('utf8');
 if(typeof value!=='string'||value.length>2*1024*1024||!/^\s*[\[{]/.test(value))return null;
 try{return JSONBig.parse(value);}catch{return null;}
}
export function collectZdbRecord(record,{grid,accountUid},members,report){
 if(!record||typeof record!=='object'||Array.isArray(record))return;
 const value=record.data&&typeof record.data==='object'?record.data:record;
 const destination=String(value.idTo||value.threadId||'').replace(/^g/,'');
 if(destination&&destination!==grid)return;
 const add=(uid,reaction,msgId)=>{
  uid=normalizeUid(uid==='0'?accountUid:uid);if(!uid)return;
  const previous=members.get(uid);members.set(uid,{...previous,uid,accountUid,groupId:grid,groupName:grid,name:previous?.name||'',avatar:'',isAdmin:false,
   fromChat:!reaction||Boolean(previous?.fromChat),fromReaction:reaction||Boolean(previous?.fromReaction),zdbSource:true,
   ...(reaction?{reactionSource:'phone_zdb',reactionMessageIds:[...new Set([...(previous?.reactionMessageIds||[]),...(msgId?[String(msgId)]:[])])]}:{})});
 };
 const content=typeof value.content==='object'?value.content:parseZdbJson(value.content);
 if(value.msgType==='chat.reaction'){
  if(value.reactions&&value.rMsgId){
   const groups=parseWebReactions([{...value,idTo:'g'+grid}],{grid,selfUid:accountUid});
   for(const member of groups.flatMap(group=>group.members))for(const msg of member.reactionMessageIds)add(member.uid,true,msg);
   report.recognizedReactionRecords++;return;
  }
  if(normalizeUid(value.uidFrom)&&content&&Number(content.rType)>0){add(String(value.uidFrom),true,content.rMsg?.[0]?.gMsgID||content.rMsg?.[0]?.cMsgID);report.recognizedReactionRecords++;}
  return;
 }
 // Only the explicit native message sender field is accepted; arbitrary numeric SQLite values are never IDs.
 if(value.msgType&&normalizeUid(value.uidFrom)){add(String(value.uidFrom),false);report.recognizedMessageRecords++;}
}
export function groupToken(name){
 return name.match(/^4_\w+?_([A-Za-z0-9]+)\.db$/)?.[1]||name.match(/^group_([A-Za-z0-9]+)\.db$/)?.[1]||name.match(/^([A-Za-z0-9]+)\.db$/)?.[1]||'';
}
export function decodeBinNet(bytes,depth=0){
 const b=Buffer.from(bytes);if(depth>4||b.length<8)return null;
 let offset=0;const fields=[];
 while(offset+8<=b.length){const tag=b.readUInt32BE(offset),length=b.readUInt32BE(offset+4);if(length>b.length-offset-8||fields.length>=500)return null;
  const body=b.subarray(offset+8,offset+8+length);fields.push({tag,json:parseZdbJson(body),children:decodeBinNet(body,depth+1)});offset+=8+length;
 }return offset===b.length?fields:null;
}
export async function inspectZdbEntries(entries,{grid,accountUid,resolveGroups=async ids=>Object.fromEntries(ids.map(id=>[id,id])),resolveSenders=async()=>({})}={}){
 const tokens=[...new Set(entries.map(entry=>groupToken(entry.name)).filter(Boolean))];
 const resolved=await resolveGroups(tokens),members=new Map();
 const report={files:entries.length,groupFiles:tokens.length,targetFiles:0,tables:[],rows:0,blobValues:0,unparsedBlobValues:0,recognizedReactionRecords:0,recognizedMessageRecords:0,reactorUids:0,senderUids:0,binNetTags:[],binNetJsonKeys:[]};
 const mobileSenders=new Set();
 const SQL=await (sqlReady??=initSqlJs());
 for(const entry of entries){const token=groupToken(entry.name);if(!token||String(resolved[token]||'')!==grid)continue;report.targetFiles++;
  if(entry.data.subarray(0,16).toString()!=='SQLite format 3\0')throw Error('File hội thoại chưa phải SQLite được hỗ trợ.');
  const db=new SQL.Database(entry.data);
  try{
   const tableNames=db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")[0]?.values.flat()||[];
   if(tableNames.length>200)throw Error('Số bảng SQLite vượt giới hạn.');
   for(const table of tableNames){
    const columns=db.exec(`PRAGMA table_info(${quote(table)})`)[0]?.values.map(row=>String(row[1]))||[];
    const summary={name:table,columns,rows:0};report.tables.push(summary);
    if(columns.length>200)throw Error('Số cột SQLite vượt giới hạn.');
    const selection=columns.map(col=>`CASE WHEN typeof(${quote(col)})='blob' THEN ${quote(col)} ELSE CAST(${quote(col)} AS TEXT) END AS ${quote(col)}`).join(',');
    const statement=db.prepare(`SELECT ${selection} FROM ${quote(table)}`);
    try{while(statement.step()){
     if(++report.rows>500000)throw Error('Số bản ghi ZDB vượt giới hạn.');summary.rows++;
     const row=statement.getAsObject();collectZdbRecord(row,{grid,accountUid},members,report);
     if(table==='ChatContent'&&normalizeUid(row.SenderId)&&row.MsgType!==undefined)mobileSenders.add(String(row.SenderId));
     for(const value of Object.values(row)){
      if(value instanceof Uint8Array){report.blobValues++;const fields=decodeBinNet(value);
       if(!parseZdbJson(value)&&!fields)report.unparsedBlobValues++;
       const walk=items=>{for(const field of items||[]){report.binNetTags.push(field.tag);if(field.json){report.binNetJsonKeys.push(...Object.keys(field.json));collectZdbRecord(field.json,{grid,accountUid},members,report);}walk(field.children);}};walk(fields);
      }
      const parsed=parseZdbJson(value);if(parsed){for(const record of Array.isArray(parsed)?parsed:[parsed])collectZdbRecord(record,{grid,accountUid},members,report);}
     }
    }}finally{statement.free();}
   }
  }finally{db.close();}
 }
 const senderMap=await resolveSenders([...mobileSenders]);
 for(const nativeId of mobileSenders)if(normalizeUid(senderMap[nativeId]))collectZdbRecord({uidFrom:senderMap[nativeId],msgType:'chat.zdb',idTo:grid},{grid,accountUid},members,report);
 report.mobileSenderIds=mobileSenders.size;report.unresolvedMobileSenders=[...mobileSenders].filter(id=>!normalizeUid(senderMap[id])).length;
 report.binNetTags=[...new Set(report.binNetTags)].sort((a,b)=>a-b);report.binNetJsonKeys=[...new Set(report.binNetJsonKeys)].slice(0,200);
 report.reactorUids=[...members.values()].filter(row=>row.fromReaction).length;
 report.senderUids=[...members.values()].filter(row=>row.fromChat).length;
 return {members:[...members.values()],report};
}
