import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';

// A dedicated application profile, never the user's normal Chrome profile.
// The debugging transport is an inherited pipe, not a listening TCP port.
export async function openManagedZaloBrowser(profile) {
    const executable = [process.env.ZALO_CHROME_PATH,
        'C:/Program Files/Google/Chrome/Application/chrome.exe',
        'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']
        .find(value => value && fs.existsSync(value));
    if (!executable) throw Error('Không tìm thấy Chrome/Edge trên máy chạy tool. Cài trình duyệt hoặc cấu hình ZALO_CHROME_PATH.');
    fs.mkdirSync(profile,{recursive:true});
    const child=spawn(executable,['--remote-debugging-pipe',`--user-data-dir=${path.resolve(profile)}`,
        '--no-first-run','--no-default-browser-check','--new-window','--window-size=1000,800','about:blank'],
        {windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
    let sequence=0,buffer='',ended=false;
    const pending=new Map();
    const fail=()=>{ended=true;for(const item of pending.values())item.reject(Error('Cửa sổ Zalo riêng đã đóng. Bấm kết nối lại để dùng phiên đã lưu.'));pending.clear();};
    child.on('error',fail);child.on('exit',fail);
    child.stdio[4].on('data',chunk=>{
        buffer+=chunk.toString();
        for(;;){const end=buffer.indexOf('\0');if(end<0)break;const raw=buffer.slice(0,end);buffer=buffer.slice(end+1);
            let message;try{message=JSON.parse(raw);}catch{continue;}
            const item=pending.get(message.id);if(!item)continue;pending.delete(message.id);
            message.error?item.reject(Error(message.error.message)):item.resolve(message.result);
        }
    });
    function call(method,params={},sessionId){return new Promise((resolve,reject)=>{
        if(ended)return reject(Error('Cửa sổ Zalo riêng đã đóng.'));
        const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('Trình duyệt Zalo không phản hồi kịp thời.'));},15000);
        pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});
        child.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0',error=>{if(error){const item=pending.get(id);pending.delete(id);item?.reject(error);}});
    });}
    async function close(){if(ended)return;try{await call('Browser.close');}catch{child.kill();}}
    try{
        const {targetId}=await call('Target.createTarget',{url:'about:blank'});
        const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
        await call('Page.enable',{},sessionId);
        const evaluate=async expression=>{
            const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);
            if(result.exceptionDetails)throw Error('Không đọc được kho cảm xúc của phiên Web. Hãy mở lại Zalo trong cửa sổ riêng.');
            return result.result?.value;
        };
        await call('Page.navigate',{url:'https://chat.zalo.me/'},sessionId);
        const exporter=fs.readFileSync(new URL('./browser-extension/exporter.mjs',import.meta.url),'utf8').replace(/^export /gm,'');
        return {
            close,
            async inspect(){
                const state=await evaluate(`JSON.stringify({url:location.href,uid:location.origin==='https://chat.zalo.me'?(localStorage.getItem('sh_z_recentuid')||localStorage.getItem('z_recentuid')):null,ready:!!document.querySelector('#sidebarNav, #contact-search-input, [data-id="div_Main_TabMsg"]')})`);
                const value=JSON.parse(state);
                if(value.ready&&value.url.startsWith('https://chat.zalo.me/')&&value.uid){
                    const snapshot=await evaluate(`(async()=>{${exporter};return JSON.stringify(await collectSnapshot({storage:localStorage,indexedDB}));})()`);
                    return {snapshot:JSON.parse(snapshot)};
                }
                // Only return the login screen; never expose screenshots of private chats.
                if(value.url.startsWith('https://id.zalo.me/')){
                    const image=await call('Page.captureScreenshot',{format:'png'},sessionId);
                    return {waiting:true,qrDataUrl:'data:image/png;base64,'+image.data};
                }
                return {waiting:true};
            },
        };
    }catch(error){await close();throw error;}
}
