import {DiscordSDK} from '@discord/embedded-app-sdk';
import {checkActivityContext,safeActivityError,withTimeout,oauthReason,authorizeActivity} from './context.js';
const error=document.getElementById('error'),phone=document.getElementById('phone');
let stage='SDK';
function progress(step,message){stage=step;error.textContent=message;}
async function init(){
 progress('SDK','Conectando ao Discord…');
 const clientId=document.querySelector('meta[name="discord-client-id"]')?.content;
 const context=checkActivityContext(window.location.search,clientId);
 if(context){error.textContent='Abra a Activity pelo botão Ver prévia dentro do Discord. ('+context+').';return;}
 stage='SDK_CONEXAO';
 let sdk;
 try{sdk=new DiscordSDK(clientId,{disableConsoleLogOverride:true});}catch(e){const code=safeActivityError(e);throw Object.assign(Error('SDK_CONSTRUCTOR'),{code:code||'SDK_CONSTRUCTOR'});}
 await withTimeout(sdk.ready(),35000,'SDK_TIMEOUT');
 progress('AUTORIZACAO','Aguardando autorização do Discord…');
 const {code}=await authorizeActivity(sdk,clientId);
 progress('SERVIDOR','Carregando seu projeto…');
 const response=await fetch('/api/activity',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,instance:sdk.instanceId}),signal:AbortSignal.timeout(25000),cache:'no-store'});
 if(!response.ok){let suffix='';try{const d=await response.json();const m=typeof d.error==='string'?d.error.match(/\(([A-Z0-9_]{1,40})\)/):null;if(m)suffix=' / '+m[1];}catch{}error.textContent='Servidor recusou a prévia (HTTP '+response.status+suffix+').';return;}
 const data=await response.json();
 progress('AUTENTICACAO','Validando sessão…');
 const auth=await withTimeout(sdk.commands.authenticate({access_token:data.access_token}),35000,'AUTH_TIMEOUT');
 if(!auth)throw Error('AUTH_EMPTY');
 progress('INTERFACE','Montando celular virtual…');
 window.startApp(data.draft);phone.hidden=false;error.hidden=true;
}
init().catch(e=>{const code=safeActivityError(e);
 const reason=stage==='AUTORIZACAO'&&code==='5000'?oauthReason(e):'';
 const hints={REDIRECT_URI:'Confira os redirecionamentos OAuth2 no portal do Nyvox.',CONSENT_REQUIRED:'O Discord exige autorização da conta.',ACCESS_DENIED:'Autorização recusada ou cancelada.',INVALID_SCOPE:'O Discord recusou a permissão identify.',INVALID_CLIENT:'O Discord recusou a aplicação OAuth2.',INVALID_REQUEST:'O Discord considerou a solicitação inválida.',DISCORD_UNAVAILABLE:'O serviço OAuth2 está indisponível.',OAUTH_UNKNOWN:'O Discord não informou uma causa reconhecida.'};
 error.textContent='Não foi possível abrir a prévia ('+stage+(code?' / '+code:'')+(reason?' / '+reason:'')+').'+(reason?' '+(hints[reason]||''):'')+(code==='SDK_TIMEOUT'?' Encerre a Activity e abra em outro canal, sem recarregar a página.':'');});
