export function captureSessionCredentials(api, previous){
 const ctx=api.getContext();
 if(String(ctx.uid)!==String(previous.uid))throw Error('Không lưu phiên của tài khoản khác.');
 const cookies=ctx.cookie?.serializeSync?.().cookies;
 if(!Array.isArray(cookies)||!cookies.length)throw Error('CookieJar hiện tại không có cookie để lưu.');
 return {...previous,uid:String(ctx.uid),imei:ctx.imei||previous.imei,userAgent:ctx.userAgent||previous.userAgent,language:ctx.language||previous.language,cookies:JSON.parse(JSON.stringify(cookies))};
}
