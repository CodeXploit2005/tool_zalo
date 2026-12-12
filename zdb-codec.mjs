import crypto from 'node:crypto';
import XzPackage from 'xz-decompress';
const {XzReadableStream}=XzPackage;
import {boundedBytes} from './zdb-transfer.mjs';

export function verifyZdbDownload(bytes,info){
 const size=Number(info.file_size);if(Number.isFinite(size)&&size>0&&bytes.length!==size)throw Error('Gói ZDB tải về thiếu dữ liệu hoặc sai kích thước.');
 const checksum=String(info.checksum_code||'');
 if(/^[a-f\d]{32}$/i.test(checksum)&&crypto.createHash('md5').update(bytes).digest('hex').toLowerCase()!==checksum.toLowerCase())throw Error('Checksum gói ZDB không khớp; không nhập dữ liệu.');
}

export function decryptZdbKey(privateKey,encryptedKey){
 const cipher=Buffer.from(encryptedKey,'base64');
 const encoded=crypto.privateDecrypt({key:privateKey,padding:crypto.constants.RSA_NO_PADDING},cipher);
 const separator=encoded.indexOf(0,2);
 if(encoded[0]!==0||encoded[1]!==2||separator<10)throw Error('Khóa RSA của gói ZDB không hợp lệ.');
 const raw=encoded.subarray(separator+1);if(raw.length<16)throw Error('Khóa ZDB quá ngắn.');
 return Buffer.from(raw.toString('hex').toUpperCase().slice(0,32),'ascii');
}
export function decryptZdb(buffer,key){
 for(const start of [0,4]){
  const length=Math.floor((buffer.length-start)/16)*16;if(length<16)continue;
  const chunks=[];let valid=true;
  for(let offset=0;offset<length;offset+=65536){const decipher=crypto.createDecipheriv('aes-256-cbc',key,Buffer.alloc(16));decipher.setAutoPadding(false);
   const plain=Buffer.concat([decipher.update(buffer.subarray(start+offset,start+Math.min(offset+65536,length))),decipher.final()]);
   if(!offset&&plain.subarray(0,6).toString()!=='ZDB4.0'){valid=false;break;}chunks.push(plain);
  }if(valid)return Buffer.concat(chunks);
 }throw Error('Không giải mã được ZDB4.0 bằng khóa của yêu cầu này.');
}
export function parseZdbToc(buffer,{limit=512*1024*1024}={}){
 if(buffer.length<18||buffer.subarray(0,6).toString()!=='ZDB4.0')throw Error('Gói không phải ZDB4.0.');
 const count=buffer.readUInt32BE(14);if(count>100000)throw Error('Mục lục ZDB quá lớn.');
 const entries=[];let offset=18,total=0;const names=new Set();
 for(let i=0;i<count;i++){
  if(offset+4>buffer.length)throw Error('Mục lục ZDB bị cắt.');const length=buffer.readUInt32BE(offset);offset+=4;
  if(!length||length>4096||offset+length+4>buffer.length)throw Error('Tên mục ZDB không hợp lệ.');
  const name=buffer.toString('utf8',offset,offset+length).replace(/\0+$/,'');offset+=length;
  if(!/^[\w.-]+\.db$/.test(name)||name.includes('..')||names.has(name))throw Error('Tên file ZDB không an toàn hoặc bị trùng.');names.add(name);
  const size=buffer.readUInt32BE(offset);offset+=4;total+=size;if(total>limit)throw Error('Dữ liệu giải nén ZDB quá lớn.');entries.push({name,size});
 }return {entries,xzOffset:offset,total};
}
export async function unpackZdb(buffer){
 const toc=parseZdbToc(buffer);let xz=buffer.subarray(toc.xzOffset);
 if(xz.subarray(0,6).toString('hex')!=='fd377a585a00')throw Error('Luồng nén trong ZDB không phải XZ.');
 // The mobile container may have encrypted filler after the XZ stream. Validate the footer before trimming.
 let end=xz.length;
 const crc32=bytes=>{let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;};
 for(let i=xz.length;i>=Math.max(12,xz.length-65536);i--)if(xz[i-2]===0x59&&xz[i-1]===0x5a){const footer=xz.subarray(i-12,i);
  if(footer[8]===xz[6]&&footer[9]===xz[7]&&footer.readUInt32LE(0)===crc32(footer.subarray(4,10))){end=i;break;}}
 xz=xz.subarray(0,end);
 const plain=await boundedBytes(new XzReadableStream(new Blob([xz]).stream()),toc.total+65536);
 if(plain.length!==toc.total)throw Error('Kích thước SQLite trong ZDB không khớp mục lục.');
 let offset=0;return toc.entries.map(entry=>{const data=plain.subarray(offset,offset+entry.size);offset+=entry.size;return {...entry,data};});
}
