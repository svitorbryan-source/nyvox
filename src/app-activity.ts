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
export class ActivityStartupError extends Error{
 readonly code:string;
 constructor(code:string,message:string){super(message);this.code=code;}
}
export function activityStartupDiagnostic(error:unknown){
 if(error instanceof ActivityStartupError)return '['+error.code+'] '+error.message;
 const code=error&&typeof error==='object'&&'code' in error?String(error.code):'';
 if(code==='EADDRINUSE')return '[EADDRINUSE] A porta já está ocupada.';
 if(code==='EACCES')return '[EACCES] A hospedagem recusou a abertura da porta.';
 if(code==='ENOENT')return '[ENOENT] Arquivo da Activity ou executável não encontrado.';
 if(code==='ERR_MODULE_NOT_FOUND'||code==='MODULE_NOT_FOUND')return '[DEPENDENCIA_AUSENTE] Execute npm install novamente.';
 return '[INICIALIZACAO] Falha inesperada ao iniciar o servidor.';
}
const selections=new ActivitySelections();
let server:Server|undefined,ready=false;
let startupStatus='servidor ainda não inicializado';
export function activityStatus(){return startupStatus;}
export function recordActivityStartupFailure(e:unknown){startupStatus=activityStartupDiagnostic(e);}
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
 const options={entryPoints:[fileURLToPath(new URL('../activity/client.js',import.meta.url))],bundle:true,platform:'browser' as const,format:'iife' as const,target:['es2020'],minify:true,write:false,logLevel:'silent' as const};
 try{const {build}=await import('esbuild');const output=(await build(options)).outputFiles?.[0];if(!output)throw Error('Bundle ausente.');return output.text;}
 catch{console.warn('Nyvox Activity: esbuild nativo indisponível; tentando compilador WebAssembly.');}
 try{const {build,stop}=await import('esbuild-wasm');try{const output=(await build(options)).outputFiles?.[0];if(!output)throw Error('Bundle ausente.');return output.text;}finally{stop();}}
 catch{throw new ActivityStartupError('BUNDLE_FALHOU','Não foi possível compilar a interface. Verifique npm install e as dependências da Activity.');}
}
function json(res:ServerResponse,status:number,data:unknown){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
async function body(req:IncomingMessage){
 if(!req.headers['content-type']?.startsWith('application/json'))throw Error('invalid content');
 let n=0;const parts:Buffer[]=[];
 for await(const part of req){const b=Buffer.from(part);n+=b.length;if(n>4096)throw Error('too large');parts.push(b);}
 return JSON.parse(Buffer.concat(parts).toString()) as Record<string,unknown>;
}
const AUTH_SERVICE='https://nyvox-activity-auth.vercel.app/api/exchange';
const AUTH_CLIENT_ID='1577423127619829912';
export async function exchangeIdentity(code:string,clientId:string,secret?:string){
 if(!secret&&clientId!==AUTH_CLIENT_ID)throw new ActivityStartupError('CLIENT_ID_INVALIDO','O serviço de autenticação só aceita o Nyvox.');
 const response=secret
  ?await fetch('https://discord.com/api/v10/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,client_secret:secret,grant_type:'authorization_code',code}),signal:AbortSignal.timeout(8000),redirect:'error'})
  :await fetch(AUTH_SERVICE,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({client_id:clientId,code}),signal:AbortSignal.timeout(12000),redirect:'error'});
 if(!secret&&response.status===503)throw new ActivityStartupError('AUTH_SERVICE_503','Configure o segredo OAuth2 no serviço da Vercel.');
 if(!response.ok){console.warn('Nyvox Activity: OAuth HTTP '+response.status);throw new ActivityStartupError('OAUTH_HTTP_'+response.status,'Discord recusou a troca de autorização.');}
 const token=await response.json() as {access_token?:unknown;scope?:unknown};
 if(typeof token.access_token!=='string'||typeof token.scope!=='string'||!token.scope.split(' ').includes('identify'))throw Error('invalid oauth scope');
 const me=await fetch('https://discord.com/api/v10/users/@me',{headers:{Authorization:'Bearer '+token.access_token},signal:AbortSignal.timeout(8000),redirect:'error'});
 if(!me.ok){console.warn('Nyvox Activity: identidade HTTP '+me.status);throw new ActivityStartupError('IDENTIDADE_HTTP_'+me.status,'Não foi possível validar sua identidade.');}const user=await me.json() as {id?:unknown};
 if(typeof user.id!=='string'||!/^\d{17,20}$/.test(user.id))throw Error('invalid user');
 return {user:user.id,access_token:token.access_token};
}
export async function startActivityServer(store:AppStore,clientId:string){
 if(process.env.NYVOX_ACTIVITY_ENABLED?.trim().toLowerCase()!=='true'){startupStatus='NYVOX_ACTIVITY_ENABLED não está definido como true';console.log('Nyvox Activity: desativada por configuração.');return;}
 const secret=process.env.NYVOX_ACTIVITY_CLIENT_SECRET?.trim();
 const port=Number(process.env.NYVOX_ACTIVITY_PORT||process.env.PORT||3000);
 if(!secret&&clientId!==AUTH_CLIENT_ID)throw new ActivityStartupError('CLIENT_SECRET_AUSENTE','Configure um segredo local para esta aplicação.');
 if(!secret)console.log('Nyvox Activity: autenticação remota pela Vercel; segredo não necessário na FadeHost.');
 if(!Number.isInteger(port)||port<1||port>65535)throw new ActivityStartupError('PORTA_INVALIDA','NYVOX_ACTIVITY_PORT/PORT deve ser um número de 1 a 65535.');
 if(!/^\d{17,20}$/.test(clientId))throw new ActivityStartupError('CLIENT_ID_INVALIDO','O ID da aplicação é inválido.');
 console.log('Nyvox Activity: configuração presente; preparando interface na porta '+port+'.');
 const asset=(name:string)=>{try{return readFileSync(new URL('../site/'+name,import.meta.url),'utf8');}catch{throw new ActivityStartupError('ASSET_AUSENTE','Arquivo necessário da Activity ausente: '+name);}};
 const html=asset('app-preview.html').replace('<script defer src="/app-runtime.js"></script><script defer src="/app-preview.js"></script>','<meta name="discord-client-id" content="'+clientId+'"><script defer src="/app-runtime.js"></script><script defer src="/activity.js"></script>').replace('/app-runtime.js"','/app-runtime.js?v=5"').replace('/app-runtime.css"','/app-runtime.css?v=5"').replace('/app-preview.css"','/app-preview.css?v=5"').replace('Carregando seu projeto…','Conectando ao Discord…').replace('<html lang="pt-BR">','<html lang="pt-BR" translate="no">').replace('<script defer src="/activity.js">','<script defer src="/activity.js?v=5">');
 const files=new Map([['/',['text/html; charset=utf-8',html]],['/app-runtime.css',['text/css; charset=utf-8',asset('app-runtime.css')]],['/app-preview.css',['text/css; charset=utf-8',asset('app-preview.css')]],['/app-runtime.js',['text/javascript; charset=utf-8',asset('app-runtime.js')]],['/activity.js',['text/javascript; charset=utf-8',await buildActivityBundle()]]]);
 console.log('Nyvox Activity: interface compilada; iniciando servidor HTTP.');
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
   if(!draft){console.warn('Nyvox Activity: projeto não vinculado à instância autenticada.');json(res,403,{error:'Abra Ver prévia no seu projeto pelo Nyvox. Nenhum projeto foi autorizado para você nesta sessão.'});return;}
   console.log('Nyvox Activity: projeto autorizado e entregue.');json(res,200,{access_token:auth.access_token,draft});
  }catch(e){const code=e instanceof ActivityStartupError?e.code:'AUTENTICACAO';console.warn('Nyvox Activity: '+code);if(!res.headersSent)json(res,400,{error:'Não foi possível autenticar a prévia ('+code+'). Abra novamente no Discord.'});}
  finally{concurrent--;}
 });
 instanceServer.requestTimeout=30000;instanceServer.headersTimeout=10000;instanceServer.maxRequestsPerSocket=100;
 await new Promise<void>((resolve,reject)=>{instanceServer.once('error',reject);instanceServer.listen(port,'0.0.0.0',()=>{instanceServer.off('error',reject);resolve();});});
 server=instanceServer;ready=true;startupStatus='pronta';server.on('error',()=>{ready=false;startupStatus='servidor HTTP indisponível';console.error('Nyvox Activity: servidor indisponível.');});console.log('Nyvox Activity: servidor pronto na porta '+port);
}
export function closeActivityServer(){ready=false;server?.close();server=undefined;}
