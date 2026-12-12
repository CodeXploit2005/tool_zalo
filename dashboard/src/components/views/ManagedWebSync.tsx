"use client";
import React, {useEffect,useRef,useState} from 'react';
import {apiFetch} from '@/lib/api';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';

type WebStatus={status:string;active:boolean;accountUid?:string;message:string;qrDataUrl?:string|null;reactorUids?:number;messageSnapshots?:number;groups?:{grid:string;reactorUids:number;messages:number}[];lastCheckedAt?:string};
const idle:WebStatus={status:'idle',active:false,message:'Kết nối một lần để tự nhận UID cảm xúc từ Zalo Web.'};
export function ManagedWebSync({accountUid,grid,disabled}:{accountUid?:string;grid:string;disabled:boolean}){
    const [state,setState]=useState<WebStatus>(idle);
    const [busy,setBusy]=useState(false);
    const owner=useRef(accountUid);owner.current=accountUid;
    const revision=useRef(0);
    useEffect(()=>{
        setState(idle);if(!accountUid)return;
        let ended=false,timer:ReturnType<typeof setTimeout>;
        const poll=async()=>{const current=revision.current;
            try{const next=await apiFetch<WebStatus>('/api/managed-web/status?accountUid='+encodeURIComponent(accountUid));if(!ended&&owner.current===accountUid&&revision.current===current)setState(next);}catch{/* retain last status */}
            if(!ended)timer=setTimeout(poll,2000);
        };
        void poll();return()=>{ended=true;clearTimeout(timer);};
    },[accountUid]);
    const action=async(name:string)=>{
        if(!accountUid||busy)return;const uid=accountUid;revision.current++;setBusy(true);
        try{const next=await apiFetch<WebStatus>('/api/managed-web/'+name,{method:'POST',body:JSON.stringify({accountUid:uid})});if(owner.current===uid)setState(next);}
        catch(error){if(owner.current===uid)setState(previous=>({...previous,status:'error',message:(error as Error).message}));}
        finally{revision.current++;setBusy(false);}
    };
    const selected=state.groups?.find(group=>group.grid===grid);
    return <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="font-semibold text-sm">Cảm xúc từ Zalo Web</h2><p className="text-xs text-[var(--text-secondary)] mt-1">Đăng nhập QR trong cửa sổ riêng, mở nhóm cần lấy cảm xúc. Tool tự lưu UID về đúng tài khoản.</p></div>
            <div className="flex gap-2 flex-wrap">
                <Button size="sm" variant={state.status==='connected'?'success':'primary'} loading={busy} disabled={!accountUid||disabled} onClick={()=>void action(state.active?'capture':'start')}>{state.active?'Lấy dữ liệu ngay':'Kết nối Zalo Web'}</Button>
                {state.active?<Button size="sm" variant="secondary" disabled={busy} onClick={()=>void action('stop')}>Đóng phiên riêng</Button>:null}
            </div>
        </div>
        <p role="status" aria-live="polite" className={`text-xs ${state.status==='error'?'text-red-400':'text-[var(--text-secondary)]'}`}>{state.message}</p>
        {state.qrDataUrl?<div className="space-y-2"><p className="text-xs">Quét mã và xác nhận bằng Zalo trên điện thoại:</p><img src={state.qrDataUrl} alt="Màn hình đăng nhập Zalo Web riêng" className="max-w-full w-[480px] rounded-xl" /></div>:null}
        {state.status==='connected'?<p className="text-xs text-emerald-500">{state.reactorUids||0} UID cảm xúc trong kho Web · {state.messageSnapshots||0} bản ghi{grid?` · Nhóm đang chọn: ${selected?.reactorUids||0} UID / ${selected?.messages||0} tin có cảm xúc`:''}</p>:null}
        {state.active?<p className="text-xs text-amber-500">Realtime API được tạm dừng khi mở phiên Web riêng để tránh Zalo ngắt kết nối trùng.</p>:null}
    </Card>;
}
