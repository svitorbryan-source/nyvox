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

export function oauthReason(e){
 const raw=e&&typeof e==='object'&&typeof e.message==='string'?e.message.toLowerCase():'';
 if(/redirect[_ ]uri|redirect uri|redirect url/.test(raw))return 'REDIRECT_URI';
 if(/consent_required|interaction_required|login_required|consent required|interaction required|login required|not previously authorized/.test(raw))return 'CONSENT_REQUIRED';
 if(/access_denied|user denied|user cancelled|user canceled|authorization denied/.test(raw))return 'ACCESS_DENIED';
 if(/invalid_scope|invalid scope/.test(raw))return 'INVALID_SCOPE';
 if(/invalid_client|unauthorized_client|invalid client|unauthorized client/.test(raw))return 'INVALID_CLIENT';
 if(/unsupported_response_type/.test(raw))return 'UNSUPPORTED_RESPONSE_TYPE';
 if(/invalid_request/.test(raw))return 'INVALID_REQUEST';
 if(/temporarily_unavailable|server_error/.test(raw))return 'DISCORD_UNAVAILABLE';
 return 'OAUTH_UNKNOWN';
}
export async function authorizeActivity(sdk,clientId){
 const args={client_id:clientId,response_type:'code',state:'',scope:['identify']};
 try{return await withTimeout(sdk.commands.authorize({...args,prompt:'none'}),90000,'AUTORIZACAO_TIMEOUT');}
 catch(e){
  if(safeActivityError(e)!=='5000'||oauthReason(e)!=='CONSENT_REQUIRED')throw e;
  // Optional prompt omitted: let Discord present its own authorization UI.
  return await withTimeout(sdk.commands.authorize(args),90000,'AUTORIZACAO_TIMEOUT');
 }
}
