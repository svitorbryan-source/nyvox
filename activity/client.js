import {DiscordSDK} from '@discord/embedded-app-sdk';
const error=document.getElementById('error'),phone=document.getElementById('phone');
let stage='SDK';
function progress(step,message){stage=step;error.textContent=message;}
function codeOf(e){const c=e&&typeof e==='object'?e.code:null;return typeof c==='number'&&Number.isSafeInteger(c)?String(c):typeof c==='string'&&/^[A-Z0-9_]{1,40}$/.test(c)?c:'';}
async function init(){
 progress('SDK','Conectando ao Discord…');
 const clientId=document.querySelector('meta[name="discord-client-id"]').content;
 const sdk=new DiscordSDK(clientId,{disableConsoleLogOverride:true});
 await Promise.race([sdk.ready(),new Promise((_,reject)=>setTimeout(()=>reject(Error('SDK_TIMEOUT')),15000))]);
 progress('AUTORIZACAO','Aguardando autorização do Discord…');
 const {code}=await sdk.commands.authorize({client_id:clientId,response_type:'code',state:'',prompt:'none',scope:['identify']});
 progress('SERVIDOR','Carregando seu projeto…');
 const response=await fetch('/api/activity',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,instance:sdk.instanceId}),signal:AbortSignal.timeout(25000),cache:'no-store'});
 if(!response.ok){let suffix='';try{const d=await response.json();const m=typeof d.error==='string'?d.error.match(/\(([A-Z0-9_]{1,40})\)/):null;if(m)suffix=' / '+m[1];}catch{}error.textContent='Servidor recusou a prévia (HTTP '+response.status+suffix+').';return;}
 const data=await response.json();
 progress('AUTENTICACAO','Validando sessão…');
 const auth=await sdk.commands.authenticate({access_token:data.access_token});
 if(!auth)throw Error('AUTH_EMPTY');
 progress('INTERFACE','Montando celular virtual…');
 window.startApp(data.draft);phone.hidden=false;error.hidden=true;
}
init().catch(e=>{const code=codeOf(e);error.textContent='Não foi possível abrir a prévia ('+stage+(code?' / '+code:'')+').';});
