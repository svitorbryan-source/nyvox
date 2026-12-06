import {createServer} from 'node:http';
import type {IncomingMessage,Server,ServerResponse} from 'node:http';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import type {ButtonInteraction} from 'discord.js';
import type {AppDraft} from './app-render.ts';
import type {AppStore} from './app-store.ts';
import {RuleError} from './economy.ts';

const ttl=15*60*1000;
type Selection={guild:string;user:string;draft:string;revision:number;expires:number};
export class ActivitySelections{
 private entries=new Map<string,Selection>();
 private prune(now:number){for(const [k,v] of this.entries)if(v.expires<=now)this.entries.delete(k);}
 bind(instance:string,guild:string,user:string,d:AppDraft,now=Date.now()){
  this.prune(now);if(!instance||instance.length>256||!user)throw new RuleError('Instância inválida.');
  const key=JSON.stringify([instance,user]);
  if(this.entries.size>=500&&!this.entries.has(key))throw new RuleError('Muitas prévias abertas.');
  this.entries.set(key,{guild,user,draft:d.id,revision:d.revision,expires:now+ttl});
 }
 get(instance:string,user:string,store:AppStore,now=Date.now()){
  this.prune(now);const s=this.entries.get(JSON.stringify([instance,user]));
  if(!s)return undefined;
  const draft=store.get(s.guild,s.user,s.draft);
  if(!draft||draft.revision!==s.revision)return undefined;
  // Don't request arbitrary external image origins inside Discord's proxy.
  return {...draft,icon:''};
 }
}
const selections=new ActivitySelections();
let server:Server|undefined,ready=false;
export function activityReady(){return ready;}
export async function launchDraftActivity(i:ButtonInteraction,d:AppDraft){
 if(!ready||!i.guildId)return false;
 const result=await i.launchActivity({withResponse:true});
 const instance=result.interaction.activityInstanceId;
 if(!instance)throw new RuleError('Discord não retornou a instância da prévia.');
 selections.bind(instance,i.guildId,i.user.id,d);
 return true;
}
export async function buildActivityBundle(){
 const {build}=await import('esbuild');
 const result=await build({entryPoints:[fileURLToPath(new URL('../activity/client.js',import.meta.url))],bundle:true,platform:'browser',format:'iife',target:['es2020'],minify:true,write:false,logLevel:'silent'});
 return result.outputFiles[0].text;
}
function json(res:ServerResponse,status:number,data:unknown){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
async function body(req:IncomingMessage){
 if(!req.headers['content-type']?.startsWith('application/json'))throw Error('invalid content');
 let n=0;const parts:Buffer[]=[];
 for await(const part of req){const b=Buffer.from(part);n+=b.length;if(n>4096)throw Error('too large');parts.push(b);}
 return JSON.parse(Buffer.concat(parts).toString()) as Record<string,unknown>;
}
export async function exchangeIdentity(code:string,clientId:string,secret:string){
 const response=await fetch('https://discord.com/api/v10/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,client_secret:secret,grant_type:'authorization_code',code}),signal:AbortSignal.timeout(8000),redirect:'error'});
 if(!response.ok)throw Error('oauth failed');
 const token=await response.json() as {access_token?:unknown;scope?:unknown};
 if(typeof token.access_token!=='string'||typeof token.scope!=='string'||!token.scope.split(' ').includes('identify'))throw Error('invalid oauth scope');
 const me=await fetch('https://discord.com/api/v10/users/@me',{headers:{Authorization:'Bearer '+token.access_token},signal:AbortSignal.timeout(8000),redirect:'error'});
 if(!me.ok)throw Error('identity failed');const user=await me.json() as {id?:unknown};
 if(typeof user.id!=='string'||!/^\d{17,20}$/.test(user.id))throw Error('invalid user');
 return {user:user.id,access_token:token.access_token};
}
export async function startActivityServer(store:AppStore,clientId:string){
 if(process.env.NYVOX_ACTIVITY_ENABLED!=='true')return;
 const secret=process.env.NYVOX_ACTIVITY_CLIENT_SECRET?.trim();
 const port=Number(process.env.NYVOX_ACTIVITY_PORT||process.env.PORT||3000);
 if(!secret||!Number.isInteger(port)||port<1||port>65535||!/^\d{17,20}$/.test(clientId))throw Error('Configure NYVOX_ACTIVITY_CLIENT_SECRET e a porta.');
 const asset=(name:string)=>readFileSync(new URL('../site/'+name,import.meta.url),'utf8');
 const html=asset('app-preview.html').replace('<script defer src="/app-runtime.js"></script><script defer src="/app-preview.js"></script>','<meta name="discord-client-id" content="'+clientId+'"><script defer src="/app-runtime.js"></script><script defer src="/activity.js"></script>').replace('Carregando seu projeto…','Conectando ao Discord…');
 const files=new Map([['/',['text/html; charset=utf-8',html]],['/app-runtime.css',['text/css; charset=utf-8',asset('app-runtime.css')]],['/app-preview.css',['text/css; charset=utf-8',asset('app-preview.css')]],['/app-runtime.js',['text/javascript; charset=utf-8',asset('app-runtime.js')]],['/activity.js',['text/javascript; charset=utf-8',await buildActivityBundle()]]]);
 let concurrent=0,attempts:number[]=[];
 const instanceServer=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'");
  const path=(req.url??'').split('?')[0];
  if(req.method==='GET'&&path==='/health'){json(res,200,{ok:true});return;}
  const file=files.get(path);
  if(req.method==='GET'&&file){res.writeHead(200,{'Content-Type':file[0]});res.end(file[1]);return;}
  if(req.method!=='POST'||path!=='/api/activity'){json(res,404,{error:'Não encontrado.'});return;}
  const now=Date.now();attempts=attempts.filter(t=>t>now-60000);
  if(concurrent>=6||attempts.length>=60){json(res,429,{error:'Tente novamente em instantes.'});return;}
  concurrent++;attempts.push(now);
  try{
   const p=await body(req);
   if(typeof p.code!=='string'||!p.code||p.code.length>512||typeof p.instance!=='string'||!p.instance||p.instance.length>256){json(res,400,{error:'Solicitação inválida.'});return;}
   const auth=await exchangeIdentity(p.code,clientId,secret);
   let draft=selections.get(p.instance,auth.user,store);
   // The callback and iframe may arrive in either order.
   for(let j=0;!draft&&j<8;j++){await new Promise(r=>setTimeout(r,250));draft=selections.get(p.instance,auth.user,store);}
   if(!draft){json(res,403,{error:'Abra Ver prévia no seu projeto pelo Nyvox. Nenhum projeto foi autorizado para você nesta sessão.'});return;}
   json(res,200,{access_token:auth.access_token,draft});
  }catch{if(!res.headersSent)json(res,400,{error:'Não foi possível autenticar a prévia. Abra novamente no Discord.'});}
  finally{concurrent--;}
 });
 instanceServer.requestTimeout=20000;instanceServer.headersTimeout=10000;instanceServer.maxRequestsPerSocket=100;
 await new Promise<void>((resolve,reject)=>{instanceServer.once('error',reject);instanceServer.listen(port,'0.0.0.0',()=>{instanceServer.off('error',reject);resolve();});});
 server=instanceServer;ready=true;server.on('error',()=>{ready=false;console.error('Nyvox Activity: servidor indisponível.');});console.log('Nyvox Activity: servidor pronto na porta '+port);
}
export function closeActivityServer(){ready=false;server?.close();server=undefined;}
