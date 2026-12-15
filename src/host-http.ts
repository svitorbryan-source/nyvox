import {createServer} from 'node:http';
import type {IncomingMessage,ServerResponse} from 'node:http';

type Handler=(req:IncomingMessage,res:ServerResponse)=>void|Promise<void>;
export function hostPort(env:NodeJS.ProcessEnv=process.env){
 const port=Number(env.PORT?.trim()||env.NYVOX_ACTIVITY_PORT?.trim()||3000);
 if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Porta HTTP inválida.');
 return port;
}
function respond(res:ServerResponse,status:number,data:unknown){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 res.end(JSON.stringify(data));
}
export function createHostHttp(connected:()=>boolean){
 let activity:Handler|undefined,guard:Handler|undefined;
 const server=createServer((req,res)=>{
  const path=(req.url??'').split('?')[0];
  if((req.method==='GET'||req.method==='HEAD')&&path==='/health'){
   // Railway healthcheck verifies that the Node HTTP process is alive.
   // Discord Gateway readiness is reported separately and must not block deployment.
   const gatewayReady=connected();
   if(req.method==='HEAD'){res.writeHead(200,{'Cache-Control':'no-store'});res.end();return;}
   respond(res,200,{ok:true,process:'alive',gatewayReady});return;
  }
  if((req.method==='GET'||req.method==='HEAD')&&path==='/ready'){
   const ok=connected();
   if(req.method==='HEAD'){res.writeHead(ok?200:503,{'Cache-Control':'no-store'});res.end();return;}
   respond(res,ok?200:503,{ok,gatewayReady:ok});return;
  }
  const handler=path==='/guard'||path.startsWith('/guard/')?guard:activity;
  if(!handler){respond(res,404,{error:'Não encontrado.'});return;}
  void Promise.resolve().then(()=>handler(req,res)).catch(()=>{
   console.error('Nyvox HTTP: falha ao processar requisição.');
   if(!res.headersSent)respond(res,500,{error:'Erro interno.'});else res.destroy();
  });
 });
 server.requestTimeout=30000;server.headersTimeout=10000;server.maxRequestsPerSocket=100;
 return {server,setActivity(handler?:Handler){activity=handler;},setGuard(handler?:Handler){guard=handler;}};
}
export type HostHttp=ReturnType<typeof createHostHttp>;
export async function startHostHttp(connected:()=>boolean,port=hostPort()){
 const host=createHostHttp(connected);
 await new Promise<void>((resolve,reject)=>{
  host.server.once('error',reject);
  host.server.listen(port,'0.0.0.0',()=>{host.server.off('error',reject);resolve();});
 });
 host.server.on('error',()=>console.error('Nyvox HTTP: erro no servidor.'));
 console.log('Nyvox HTTP: /health disponível na porta '+port+'.');
 return host;
}
