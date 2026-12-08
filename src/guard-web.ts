import {randomBytes} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Client} from 'discord.js';
import {Guard,guardStatus,ownerGuild,GUARD_SWITCHES,guardSwitch} from './guard.ts';
import {ownerFor} from './owners.ts';
const random=()=>randomBytes(32).toString('hex'),ttl=15*60000;
const esc=(x:unknown)=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const cookie=(req:IncomingMessage,name:string)=>req.headers.cookie?.split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1)??'';
function setCookie(res:ServerResponse,name:string,v:string,age:number){res.setHeader('Set-Cookie',name+'='+v+'; Path=/guard; Max-Age='+age+'; Secure; HttpOnly; SameSite=Lax');}
function page(res:ServerResponse,status:number,body:string){
 res.writeHead(status,{'Content-Type':'text/html; charset=utf-8'});
 res.end('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nyvox Guard</title><style>body{background:#101014;color:#eee;font:16px system-ui;margin:0}main{max-width:720px;margin:40px auto;padding:20px}section{background:#1d1d25;border:1px solid #363641;border-radius:14px;padding:20px;margin:16px 0}button,a{color:#e7d9ff}button{background:#48336c;border:0;padding:10px 14px;border-radius:8px;margin:6px;cursor:pointer}input{padding:10px;max-width:90%;background:#111;color:white;border:1px solid #666;border-radius:6px}small{color:#aaa}</style><main><h1>Nyvox Guard</h1>'+body+'</main></html>');
}
function redirect(res:ServerResponse,url:string){res.writeHead(303,{Location:url});res.end();}
async function form(req:IncomingMessage){if(!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded'))throw Error('content');let n=0;const a:Buffer[]=[];for await(const p of req){const b=Buffer.from(p);n+=b.length;if(n>2048)throw Error('size');a.push(b);}return new URLSearchParams(Buffer.concat(a).toString());}
type Session={user:string;csrf:string;expires:number};
export function guardWeb(client:Client,guard:Guard,env=process.env){
 const origin=env.NYVOX_GUARD_ORIGIN?.trim()||'https://nyvox.fadehost.app',secret=env.NYVOX_GUARD_CLIENT_SECRET?.trim(),id=env.DISCORD_CLIENT_ID?.trim()||'1577423127619829912';
 const validOrigin=/^https:\/\/[a-zA-Z0-9.-]+(?::\d+)?$/.test(origin),callback=origin+'/guard/callback';
 const states=new Map<string,number>(),sessions=new Map<string,Session>();
 let exchanging=0;
 return async(req:IncomingMessage,res:ServerResponse)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  const u=new URL(req.url??'/guard','https://local.invalid'),now=Date.now();
  for(const [k,t] of states)if(t<now)states.delete(k);
  for(const [k,s] of sessions)if(s.expires<now)sessions.delete(k);
  try{
   if(!validOrigin||!secret||!/^\d{17,20}$/.test(id)){page(res,503,'<section>Login administrativo ainda não configurado. Use <code>.guard status</code> no Discord.</section>');return;}
   if(req.method==='GET'&&u.pathname==='/guard/login'){
    if(states.size>=100){page(res,429,'Tente novamente.');return;}
    const state=random();states.set(state,now+5*60000);setCookie(res,'nyvox_guard_state',state,300);
    redirect(res,'https://discord.com/oauth2/authorize?'+new URLSearchParams({client_id:id,response_type:'code',scope:'identify',redirect_uri:callback,state}));return;
   }
   if(req.method==='GET'&&u.pathname==='/guard/callback'){
    const state=u.searchParams.get('state')??'',code=u.searchParams.get('code')??'';
    if(!state||cookie(req,'nyvox_guard_state')!==state||!states.delete(state)||!code||code.length>512||exchanging>=4||sessions.size>=100){page(res,403,'Autorização inválida. <a href="/guard">Voltar</a>');return;}
    exchanging++;
    try{
     const r=await fetch('https://discord.com/api/v10/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:id,client_secret:secret,grant_type:'authorization_code',redirect_uri:callback,code}),signal:AbortSignal.timeout(8000),redirect:'error'});
     if(!r.ok)throw Error('oauth');const t=await r.json() as {access_token?:string;scope?:string};if(!t.access_token||!t.scope?.split(' ').includes('identify'))throw Error('scope');
     const me=await fetch('https://discord.com/api/v10/users/@me',{headers:{Authorization:'Bearer '+t.access_token},signal:AbortSignal.timeout(8000),redirect:'error'});
     if(!me.ok)throw Error('identity');const user=await me.json() as {id?:string};if(!user.id||!/^\d{17,20}$/.test(user.id))throw Error('id');
     const key=random();sessions.delete(cookie(req,'nyvox_guard_session'));sessions.set(key,{user:user.id,csrf:random(),expires:now+ttl});setCookie(res,'nyvox_guard_session',key,900);redirect(res,'/guard');return;
    }finally{exchanging--;}
   }
   const key=cookie(req,'nyvox_guard_session'),s=sessions.get(key);
   if(!s){page(res,200,'<section>Área exclusiva do proprietário do servidor ou dos donos cadastrados do Nyvox com Administrador.<p><a href="/guard/login">Entrar com Discord</a></p></section>');return;}
   const s0=guardStatus(client),hidden=(g:string)=>'<input type="hidden" name="csrf" value="'+s.csrf+'"><input type="hidden" name="guild" value="'+g+'">';
   if(req.method==='POST'&&u.pathname==='/guard'){
    if(req.headers.origin!==origin){page(res,403,'Origem inválida.');return;}
    const p=await form(req);if(p.get('csrf')!==s.csrf){page(res,403,'Sessão inválida.');return;}
    if(p.get('action')==='logout'){sessions.delete(key);setCookie(res,'nyvox_guard_session','',0);redirect(res,'/guard');return;}
    const guild=client.guilds.cache.get(p.get('guild')??'');if(!guild||!client.isReady()){page(res,403,'Servidor indisponível.');return;}
    const g=await ownerGuild(guild,s.user),action=p.get('action')??'';
    if(action==='configure'&&/^\d{17,20}$/.test(p.get('channel')??''))await guard.configure(g,p.get('channel')!);
    else if(guardSwitch(action)&&['0','1'].includes(p.get('enabled')??''))await guard.toggle(g,action,p.get('enabled')==='1');
    else if(action==='backup')await guard.backup(g);
    else {page(res,400,'Ação inválida.');return;}
    redirect(res,'/guard');return;
   }
   if(req.method==='GET'&&u.pathname==='/guard/backup'){
    const guild=client.guilds.cache.get(u.searchParams.get('guild')??'');if(!guild||!client.isReady()){page(res,403,'Servidor indisponível.');return;}
    const g=await ownerGuild(guild,s.user),b=guard.store.latest(g.id);if(!b){page(res,404,'Nenhum backup.');return;}
    res.writeHead(200,{'Content-Type':'application/json','Content-Disposition':'attachment; filename="nyvox-backup.json"'});res.end(b.body);return;
   }
   if(req.method!=='GET'||u.pathname!=='/guard'){page(res,404,'Não encontrado.');return;}
   const cards=[];
   for(const cached of client.guilds.cache.values()){
    if(cached.ownerId!==s.user&&!ownerFor(s.user))continue;
    try{const g=await ownerGuild(cached,s.user),c=guard.store.get(g.id);
     const toggles=GUARD_SWITCHES.map(k=>'<form method="post" action="/guard">'+hidden(g.id)+'<input type="hidden" name="action" value="'+k+'"><input type="hidden" name="enabled" value="'+(c?.[k]?0:1)+'"><button>'+esc(({raid:'Anti-Raid',nuke:'Anti-Nuke',young:'Alerta de conta recente',spam:'Anti-Spam',links:'Bloqueador de links'})[k])+' — '+(c?.[k]?'Desativar':'Ativar')+'</button></form>').join('');
     cards.push('<section><h2>'+esc(g.name)+'</h2><form method="post" action="/guard">'+hidden(g.id)+'<input type="hidden" name="action" value="configure"><label>Canal privado (ID) <input required pattern="[0-9]{17,20}" name="channel" value="'+esc(c?.channel)+'"></label><button>Salvar</button></form>'+toggles+'<form method="post" action="/guard">'+hidden(g.id)+'<button name="action" value="backup">Criar backup</button></form><a href="/guard/backup?guild='+g.id+'">Baixar último backup</a><p><small>Backup estrutural, sem restauração automática. Anti-Nuke apenas alerta.</small></p></section>');
    }catch{}
   }
   page(res,200,'<section>Gateway: '+esc(s0.ping??'indisponível')+' ms · RAM: '+s0.ram+' MB · CPU: '+s0.cpu+'% · uptime: '+s0.uptime+'s</section>'+(cards.join('')||'<section>Nenhum servidor autorizado está disponível.</section>')+'<form method="post" action="/guard">'+hidden('')+'<button name="action" value="logout">Sair</button></form>');
  }catch{if(!res.headersSent)page(res,400,'Operação recusada. Confira suas permissões e configurações. <a href="/guard">Voltar</a>');else res.destroy();}
 };
}
