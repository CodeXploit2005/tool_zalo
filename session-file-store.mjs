import fs from 'node:fs';
import path from 'node:path';
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
export function resolveSessionSecret(env,directory){
 if(env.SESSION_SECRET){if(env.SESSION_SECRET.length<32)throw Error('SESSION_SECRET phải có ít nhất 32 ký tự ngẫu nhiên.');return env.SESSION_SECRET;}
 if(env.NODE_ENV==='production')throw Error('Thiếu SESSION_SECRET. Cấu hình khóa cố định trước khi chạy production.');
 fs.mkdirSync(directory,{recursive:true});const filename=path.join(directory,'_session.key');
 if(!fs.existsSync(filename))try{fs.writeFileSync(filename,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});}catch(error){if(error.code!=='EEXIST')throw error;}
 const secret=fs.readFileSync(filename,'utf8').trim();if(secret.length<32)throw Error('Khóa phiên local không hợp lệ. Không ghi đè dữ liệu đã lưu.');return secret;
}
export function createSessionCodec(secret){
 if(typeof secret!=='string'||secret.length<32)throw Error('Khóa phiên không hợp lệ.');
 const key=createHash('sha256').update(secret).digest();
 const scope=(workspace,uid)=>Buffer.from(`zalo-session:v1:${workspace}:${uid}`);
 return {
  encode(session,workspace,uid){
   if(String(session.uid)!==String(uid))throw Error('UID phiên không khớp tên tài khoản.');
   const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(scope(workspace,uid));
   const body=Buffer.concat([cipher.update(JSON.stringify(session),'utf8'),cipher.final()]);
   return JSON.stringify({format:'zalo-session/aes-gcm-v1',uid:String(uid),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),body:body.toString('base64')});
  },
  decode(text,workspace,uid){
   const stored=JSON.parse(text);let session=stored;
   if(stored.format){
    if(stored.format!=='zalo-session/aes-gcm-v1'||stored.uid!==String(uid))throw Error('Định dạng hoặc tài khoản phiên không hợp lệ.');
    const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(stored.iv,'base64'));decipher.setAAD(scope(workspace,uid));decipher.setAuthTag(Buffer.from(stored.tag,'base64'));
    session=JSON.parse(Buffer.concat([decipher.update(Buffer.from(stored.body,'base64')),decipher.final()]).toString('utf8'));
   }
   if(String(session.uid)!==String(uid))throw Error('UID phiên không khớp tài khoản.');return session;
  }
 };
}
export function writeSessionFile(codec,directory,workspace,session){
 const uid=String(session.uid);if(!/^[1-9]\d*$/.test(uid))throw Error('UID phiên không hợp lệ.');
 fs.mkdirSync(directory,{recursive:true});const destination=path.join(directory,`${uid}.json`);
 fs.writeFileSync(destination+'.tmp',codec.encode(session,workspace,uid),{mode:0o600});fs.renameSync(destination+'.tmp',destination);
}
export function migrateLegacySessions(codec,root){
 if(!fs.existsSync(root))return 0;let count=0;
 for(const entry of fs.readdirSync(root,{withFileTypes:true})){
  if(!entry.isDirectory()||entry.isSymbolicLink())continue;
  const directory=path.join(root,entry.name);
  for(const name of fs.readdirSync(directory)){
   if(!/^[1-9]\d*\.json$/.test(name))continue;
   const filename=path.join(directory,name),raw=fs.readFileSync(filename,'utf8');let data;
   try{data=JSON.parse(raw);}catch{continue;}
   if(data.format||String(data.uid)!==name.slice(0,-5))continue;
   writeSessionFile(codec,directory,entry.name,data);count++;
  }
 }
 return count;
}
