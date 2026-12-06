import {DiscordSDK} from '@discord/embedded-app-sdk';
const error=document.getElementById('error'),phone=document.getElementById('phone');
async function init(){
 const clientId=document.querySelector('meta[name="discord-client-id"]').content;
 const sdk=new DiscordSDK(clientId,{disableConsoleLogOverride:true});
 await Promise.race([sdk.ready(),new Promise((_,reject)=>setTimeout(()=>reject(Error('Abra esta prévia dentro do Discord.')),15000))]);
 const {code}=await sdk.commands.authorize({client_id:clientId,response_type:'code',state:'',prompt:'none',scope:['identify']});
 const response=await fetch('/api/activity',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,instance:sdk.instanceId})});
 const data=await response.json();
 if(!response.ok)throw Error(data.error||'Não foi possível abrir a prévia.');
 const auth=await sdk.commands.authenticate({access_token:data.access_token});
 if(!auth)throw Error('Não foi possível conectar ao Discord.');
 // The OAuth access token is never stored in browser storage or the bot database.
 window.startApp(data.draft);phone.hidden=false;error.hidden=true;
}
init().catch(e=>{error.textContent=e instanceof Error?e.message:'Não foi possível abrir a prévia.';});
