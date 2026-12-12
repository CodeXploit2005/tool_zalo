export class SessionAccessError extends Error {
 constructor(message, reason, status=401){super(message);this.name='SessionAccessError';this.reason=reason;this.status=status;}
}
export function sessionFailure(error){
 if(error instanceof SessionAccessError)return error;
 const message=String(error?.message||error||'');
 if(error?.status===401 || /đăng nhập thất bại|chưa đăng nhập|session (?:expired|invalid)|invalid cookie|cookie expired|not logged in|zpw_sek.*(?:thiếu|không đúng|invalid|missing)/i.test(message))return new SessionAccessError('Không khôi phục được phiên Zalo. Hãy đăng nhập lại đúng tài khoản.', 'session_restore_failed');
 return new SessionAccessError('Chưa xác minh được kết nối Zalo. '+message,'upstream_unavailable',503);
}
export function createSessionVerifier({ttlMs=30000,now=Date.now}={}){
 const verified=new WeakMap(),inflight=new WeakMap();
 return async function verify(api,expectedUid){
  if(String(api.getContext().uid)!==String(expectedUid))throw new SessionAccessError('Phiên Zalo không khớp tài khoản đã chọn.','wrong_account',409);
  const previous=verified.get(api);if(previous&&now()-previous.at<ttlMs)return previous.value;
  if(inflight.has(api))return inflight.get(api);
  const work=(async()=>{
   try{
    const value=await api.fetchAccountInfo();
    if(!value?.profile || typeof value.profile!=='object')throw Error('Zalo không trả hồ sơ tài khoản.');
    const returned=value.profile.userId;
    if(returned&&String(returned)!==String(expectedUid))throw new SessionAccessError('Hồ sơ Zalo không khớp tài khoản đã chọn.','wrong_account',409);
    verified.set(api,{at:now(),value});return value;
   }catch(error){verified.delete(api);throw sessionFailure(error);}
  })();inflight.set(api,work);
  try{return await work;}finally{inflight.delete(api);}
 };
}
