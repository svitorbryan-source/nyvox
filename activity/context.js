export function checkActivityContext(search,clientId){
 if(!/^\d{17,20}$/.test(clientId||''))return 'CLIENT_ID_INVALIDO';
 const params=new URLSearchParams(search);
 for(const [key,code] of [['frame_id','FRAME_ID_AUSENTE'],['instance_id','INSTANCE_ID_AUSENTE'],['platform','PLATAFORMA_AUSENTE']])if(!params.get(key))return code;
 if(!['desktop','mobile'].includes(params.get('platform')))return 'PLATAFORMA_INVALIDA';
 return '';
}
export function safeActivityError(e){
 const c=e&&typeof e==='object'?e.code:null;
 if(typeof c==='number'&&Number.isSafeInteger(c))return String(c);
 if(typeof c==='string'&&/^[A-Z0-9_]{1,40}$/.test(c))return c;
 if(e instanceof Error&&['SDK_TIMEOUT','AUTH_TIMEOUT','AUTH_EMPTY','AUTORIZACAO_TIMEOUT','SDK_CONSTRUCTOR'].includes(e.message))return e.message;
 return '';
}
export function withTimeout(promise,ms,code){
 let timer;
 return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(code)),ms);})]).finally(()=>clearTimeout(timer));
}
