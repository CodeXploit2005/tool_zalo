import path from 'node:path';
import {openManagedZaloBrowser} from './managed-zalo-browser.mjs';
import {parseWebReactions} from './web-reaction-import.mjs';
import {snapshotSignature} from './browser-extension/exporter.mjs';
import {saveWebSnapshot,validateWebSnapshot} from './activity-account-store.mjs';

export class ManagedZaloSession {
    constructor({directory,accountUid,openBrowser=openManagedZaloBrowser,save=saveWebSnapshot,intervalMs=10000}){
        Object.assign(this,{directory,accountUid,openBrowser,save,intervalMs});
        this.state={status:'idle',active:false,accountUid,message:'Chưa kết nối Zalo Web riêng.'};
        this.generation=0;
    }
    snapshot(){return {...this.state};}
    async start(){
        if(this.starting)return this.starting;
        if(this.browser)return this.snapshot();
        this.starting=this.launch();
        try{return await this.starting;}finally{this.starting=null;}
    }
    async launch(){
        const generation=++this.generation;
        this.state={status:'opening',active:true,accountUid:this.accountUid,message:'Đang mở cửa sổ Zalo riêng; quét QR nếu chưa đăng nhập.'};
        this.signature=null;
        try{
            const browser=await this.openBrowser(path.join(this.directory,'managed-web',this.accountUid));
            if(generation!==this.generation){await browser.close();return this.snapshot();}
            this.browser=browser;
            await this.capture();
            return this.snapshot();
        }catch(error){this.state={...this.state,status:'error',active:false,message:error.message};return this.snapshot();}
    }
    async capture(){
        if(this.reading)return this.reading;
        this.reading=this.read();
        try{return await this.reading;}finally{this.reading=null;}
    }
    async read(){
        clearTimeout(this.timer);
        const generation=this.generation;
        if(!this.browser)return this.snapshot();
        try{
            const result=await this.browser.inspect();
            if(generation!==this.generation)return this.snapshot();
            if(!result.snapshot){
                this.state={...this.state,status:'waiting_login',active:true,qrDataUrl:result.qrDataUrl||null,message:'Quét QR và xác nhận trên điện thoại. Bạn cũng có thể thao tác trong cửa sổ Zalo riêng vừa mở.'};
            }else{
                const snapshot=validateWebSnapshot(result.snapshot,this.accountUid);
                const signature=snapshotSignature(snapshot);
                const groups=parseWebReactions(snapshot,{selfUid:this.accountUid});
                const count=new Set(groups.flatMap(group=>group.members.map(member=>member.uid))).size;
                if(signature!==this.signature){this.save(this.directory,snapshot,this.accountUid);this.signature=signature;}
                this.state={status:'connected',active:true,accountUid:this.accountUid,qrDataUrl:null,lastCheckedAt:new Date().toISOString(),
                    reactorUids:count,messageSnapshots:snapshot.reactions.length,groups:groups.map(group=>({grid:group.grid,reactorUids:group.members.length,messages:group.rows})),coverage:snapshot.coverage,
                    message:count?`Đã đọc ${count} UID cảm xúc từ Zalo Web; dữ liệu tự cập nhật mỗi 10 giây.`:'Đã đăng nhập. Mở nhóm và danh sách cảm xúc trong cửa sổ Zalo riêng để nạp dữ liệu; chưa nhận UID cảm xúc.'};
            }
        }catch(error){
            this.state={...this.state,status:'error',active:false,qrDataUrl:null,message:error.message};
            const browser=this.browser;this.browser=null;await browser?.close().catch(()=>{});
        }finally{
            if(generation===this.generation&&this.browser){this.timer=setTimeout(()=>{void this.capture();},this.intervalMs);this.timer.unref?.();}
        }
        return this.snapshot();
    }
    async stop(){
        ++this.generation;clearTimeout(this.timer);
        const browser=this.browser;this.browser=null;
        this.state={...this.state,status:'stopped',active:false,qrDataUrl:null,message:'Đã đóng cửa sổ riêng. Phiên đăng nhập được giữ cho lần kết nối sau.'};
        await browser?.close();return this.snapshot();
    }
}
