import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {RuleError} from './economy.ts';
export type Kind='showcase'|'sugestoes'|'eventos';
export type Cadence='diario'|'semanal';
export type Status='open'|'approved'|'rejected'|'removed'|'closed';
export type Post={id:string;guild:string;channel:string;message:string|null;kind:Kind;actor:string;title:string;body:string;category:string;url:string;image:string;created:number;status:Status;slot:string|null;expires:number;options:string;answer:number;reward:number};
export type Panel={guild:string;kind:Kind;channel:string;message:string};
export type Schedule={guild:string;cadence:Cadence;minute:number;weekday:number};
export const KINDS=['showcase','sugestoes','eventos'] as const;
const categories=['Aplicativo','Bot','Site','Jogo','Design','Outro'] as const;
export const SHOWCASE_CATEGORIES=categories;
export function cleanText(x:string,max:number){const s=x.trim();if(!s||s.length>max||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s)||/\b(?:mfa\.[\w-]{20,}|[\w-]{24,}\.[\w-]{6,}\.[\w-]{20,}|sk-[\w-]{20,}|gsk_[\w-]{20,})\b/i.test(s))throw new RuleError('Texto inválido. Não informe credenciais.');return s;}
export function projectCategory(x:string){const s=x.trim().toLowerCase();const found=categories.find(c=>c.toLowerCase()===s);if(!found)throw new RuleError('Escolha: '+categories.join(', ')+'.');return found;}
export function projectURL(x:string,image=false){
 if(!x.trim())return '';
 if(x.length>500)throw new RuleError('Link muito longo.');
 let u:URL;try{u=new URL(x.trim());}catch{throw new RuleError('Informe um link HTTPS válido.');}
 if(u.href.length>500||u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||/[<>\s]/.test(u.href)||/\b(?:token|password|secret|api[_-]?key)=/i.test(u.search))throw new RuleError('Use um link HTTPS público sem credenciais.');
 if(image&&(!['cdn.discordapp.com','media.discordapp.net'].includes(u.hostname)||!/^\/attachments\/\d{17,20}\/\d{17,20}\/[^/]+\.(png|jpg|jpeg|webp|gif)$/i.test(u.pathname)))throw new RuleError('A imagem deve ser um link de anexo do Discord (PNG, JPG, WEBP ou GIF).');
 return u.href;
}
export function parseSchedule(cadence:Cadence,args:string[]):{minute:number;weekday:number}{
 const days=['dom','seg','ter','qua','qui','sex','sab'];
 const day=cadence==='semanal'?days.indexOf(args[0]?.normalize('NFD').replace(/[\u0300-\u036f]/g,'')):-1;
 const match=/^(\d{2}):(\d{2})$/.exec(args[cadence==='semanal'?1:0]??'');
 if(!match||Number(match[1])>23||Number(match[2])>59||cadence==='semanal'&&day<0||args.length!==(cadence==='semanal'?2:1))throw new RuleError('Use .eventos diario 19:00 ou .eventos semanal sab 19:00 (horário de Brasília).');
 return {minute:Number(match[1])*60+Number(match[2]),weekday:day};
}
const OFFSET=10800000;
export function dueSlot(s:Schedule,now=Date.now()){
 const d=new Date(now-OFFSET),minute=d.getUTCHours()*60+d.getUTCMinutes();
 if(s.cadence==='semanal'&&d.getUTCDay()!==s.weekday||minute<s.minute||minute>=s.minute+15)return null;
 const date=d.toISOString().slice(0,10);return s.cadence+':'+date;
}
export function scheduleLabel(s:Schedule){
 const h=String(Math.floor(s.minute/60)).padStart(2,'0'),m=String(s.minute%60).padStart(2,'0');
 return (s.cadence==='diario'?'Diário':'Semanal · '+['domingo','segunda','terça','quarta','quinta','sexta','sábado'][s.weekday])+' às '+h+':'+m+' (Brasília)';
}
const QUIZZES=[
 ['Qual linguagem roda nativamente no navegador?', ['JavaScript','Python','C','Rust'],0],
 ['Qual protocolo protege a navegação web?', ['FTP','HTTP','HTTPS','SMTP'],2],
 ['Qual ferramenta é usada para versionar código?', ['SQLite','Git','CSS','PNG'],1],
 ['O que representa a sigla RAM?', ['Rede de acesso móvel','Memória de acesso aleatório','Registro automático de mídia','Roteador de áudio'],1],
 ['Qual formato representa dados estruturados em objetos e listas?', ['MP3','PNG','ZIP','JSON'],3],
 ['Qual comando Git lista o estado dos arquivos?', ['git status','git image','git restart','git web'],0],
 ['Qual estrutura segue a ordem FIFO?', ['Pilha','Árvore','Fila','Grafo'],2],
 ['Qual número binário representa 5?', ['100','101','110','111'],1],
 ['Qual operação SQL consulta dados?', ['SELECT','DELETE','DROP','INSERT'],0],
 ['Qual é a complexidade de busca binária em lista ordenada?', ['O(n²)','O(n)','O(log n)','O(2ⁿ)'],2],
 ['Qual princípio limita o acesso ao necessário?', ['Privilégio mínimo','Acesso irrestrito','Senha compartilhada','Permissão global'],0],
 ['Qual resposta HTTP indica recurso não encontrado?', ['200','301','403','404'],3]
] as const;
export function quizFor(slot:string,cadence:Cadence){
 const day=Math.floor(Date.parse(slot.slice(-10)+'T00:00:00Z')/86400000);
 const [body,options,answer]=QUIZZES[((day+(cadence==='semanal'?5:0))%QUIZZES.length+QUIZZES.length)%QUIZZES.length];
 return {title:cadence==='diario'?'Quiz diário':'Desafio semanal',body,options:JSON.stringify(options),answer,reward:cadence==='diario'?25:50};
}
export class CommunityStore{
 private db:DatabaseSync;
 constructor(path:string){this.db=new DatabaseSync(path);this.db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS nyvox_community_panels(guild TEXT NOT NULL,kind TEXT NOT NULL,channel TEXT NOT NULL,message TEXT NOT NULL,PRIMARY KEY(guild,kind)); CREATE TABLE IF NOT EXISTS nyvox_community_panel_aliases(guild TEXT NOT NULL,kind TEXT NOT NULL,channel TEXT NOT NULL,message TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(guild,kind,message)); CREATE TABLE IF NOT EXISTS nyvox_community_posts(id TEXT PRIMARY KEY,guild TEXT NOT NULL,channel TEXT NOT NULL,message TEXT,kind TEXT NOT NULL,actor TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,category TEXT NOT NULL,url TEXT NOT NULL,image TEXT NOT NULL,created INTEGER NOT NULL,status TEXT NOT NULL,slot TEXT,expires INTEGER NOT NULL,options TEXT NOT NULL,answer INTEGER NOT NULL,reward INTEGER NOT NULL,UNIQUE(guild,slot)); CREATE TABLE IF NOT EXISTS nyvox_community_votes(post TEXT NOT NULL,user TEXT NOT NULL,value INTEGER NOT NULL,PRIMARY KEY(post,user),FOREIGN KEY(post) REFERENCES nyvox_community_posts(id) ON DELETE CASCADE); CREATE TABLE IF NOT EXISTS nyvox_community_schedules(guild TEXT NOT NULL,cadence TEXT NOT NULL,minute INTEGER NOT NULL,weekday INTEGER NOT NULL,PRIMARY KEY(guild,cadence)); CREATE INDEX IF NOT EXISTS nyvox_community_author ON nyvox_community_posts(guild,kind,actor,created); CREATE INDEX IF NOT EXISTS nyvox_community_expire ON nyvox_community_posts(kind,status,expires);');}
 close(){this.db.close();}
 panel(g:string,k:Kind){return this.db.prepare('SELECT * FROM nyvox_community_panels WHERE guild=? AND kind=?').get(g,k) as Panel|undefined;}
 rotatePanel(g:string,k:Kind,c:string,m:string,now=Date.now()){const old=this.panel(g,k);if(old&&old.channel===c&&old.message!==m)this.db.prepare('INSERT OR REPLACE INTO nyvox_community_panel_aliases VALUES(?,?,?,?,?)').run(g,k,old.channel,old.message,now+15*60_000);this.db.prepare('DELETE FROM nyvox_community_panel_aliases WHERE expires<=?').run(now);this.setPanel(g,k,c,m);}
 panelMessageValid(g:string,k:Kind,c:string,m:string,now=Date.now()){const current=this.panel(g,k);if(current&&current.channel===c&&current.message===m)return true;return Boolean(this.db.prepare('SELECT 1 FROM nyvox_community_panel_aliases WHERE guild=? AND kind=? AND channel=? AND message=? AND expires>?').get(g,k,c,m,now));}
 setPanel(g:string,k:Kind,c:string,m:string){this.db.prepare('INSERT INTO nyvox_community_panels VALUES (?,?,?,?) ON CONFLICT(guild,kind) DO UPDATE SET channel=excluded.channel,message=excluded.message').run(g,k,c,m);}
 schedule(g:string,cadence:Cadence,minute:number,weekday:number){this.db.prepare('INSERT INTO nyvox_community_schedules VALUES (?,?,?,?) ON CONFLICT(guild,cadence) DO UPDATE SET minute=excluded.minute,weekday=excluded.weekday').run(g,cadence,minute,weekday);}
 schedules(g?:string){return (g?this.db.prepare('SELECT * FROM nyvox_community_schedules WHERE guild=?').all(g):this.db.prepare('SELECT * FROM nyvox_community_schedules').all()) as Schedule[];}
 disable(g:string){this.db.prepare('DELETE FROM nyvox_community_schedules WHERE guild=?').run(g);}
 get(g:string,id:string){return this.db.prepare('SELECT * FROM nyvox_community_posts WHERE guild=? AND id=?').get(g,id) as Post|undefined;}
 private insert(p:Omit<Post,'id'|'message'|'status'>){const id=randomBytes(8).toString('hex');this.db.prepare('INSERT INTO nyvox_community_posts VALUES (?,?,?,NULL,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,p.guild,p.channel,p.kind,p.actor,p.title,p.body,p.category,p.url,p.image,p.created,'open',p.slot,p.expires,p.options,p.answer,p.reward);return this.get(p.guild,id)!;}
 submit(g:string,c:string,k:'showcase'|'sugestoes',u:string,title:string,body:string,category='',url='',image='',now=Date.now()){
  if(this.db.prepare('SELECT 1 FROM nyvox_community_posts WHERE guild=? AND kind=? AND actor=? AND created>?').get(g,k,u,now-600000))throw new RuleError('Aguarde 10 minutos entre publicações.');
  if(Number(this.db.prepare('SELECT COUNT(*) AS n FROM nyvox_community_posts WHERE guild=? AND kind=?').get(g,k)?.n)>=1000)throw new RuleError('Limite de publicações atingido. Contate a equipe.');
  return this.insert({guild:g,channel:c,kind:k,actor:u,title,body,category,url,image,created:now,slot:null,expires:0,options:'[]',answer:-1,reward:0});
 }
 reserve(s:Schedule,slot:string,now=Date.now()){
  const panel=this.panel(s.guild,'eventos');if(!panel)return;
  const existing=this.db.prepare('SELECT * FROM nyvox_community_posts WHERE guild=? AND slot=?').get(s.guild,slot) as Post|undefined;if(existing)return existing;
  const q=quizFor(slot,s.cadence);
  return this.insert({guild:s.guild,channel:panel.channel,kind:'eventos',actor:'',...q,category:s.cadence,url:'',image:'',created:now,slot,expires:now+3600000});
 }
 posted(g:string,id:string,message:string){this.db.prepare('UPDATE nyvox_community_posts SET message=? WHERE guild=? AND id=? AND message IS NULL').run(message,g,id);}
 discard(g:string,id:string){this.db.prepare('DELETE FROM nyvox_community_posts WHERE guild=? AND id=? AND message IS NULL AND kind<>?').run(g,id,'eventos');}
 counts(id:string){const rows=this.db.prepare('SELECT value,COUNT(*) AS n FROM nyvox_community_votes WHERE post=? GROUP BY value').all(id);return {up:Number(rows.find(r=>r.value===1)?.n??0),down:Number(rows.find(r=>r.value===-1)?.n??0),total:rows.reduce((a,r)=>a+Number(r.n),0)};}
 vote(g:string,id:string,u:string,value:1|-1){
  const p=this.get(g,id);if(!p||!p.message||p.status!=='open'||p.kind==='eventos'||p.kind==='showcase'&&value!==1)throw new RuleError('Publicação indisponível.');
  if(p.kind==='showcase'&&p.actor===u)throw new RuleError('Não é possível curtir o próprio projeto.');
  const old=this.db.prepare('SELECT value FROM nyvox_community_votes WHERE post=? AND user=?').get(id,u);
  if(old?.value===value){this.db.prepare('DELETE FROM nyvox_community_votes WHERE post=? AND user=?').run(id,u);return 'Voto removido.';}
  this.db.prepare('INSERT INTO nyvox_community_votes VALUES (?,?,?) ON CONFLICT(post,user) DO UPDATE SET value=excluded.value').run(id,u,value);
  return p.kind==='showcase'?'Curtida registrada.':'Voto registrado.';
 }
 decide(g:string,id:string,status:'approved'|'rejected'|'removed'){
  const p=this.get(g,id);if(!p||!p.message||p.status!=='open'||p.kind==='eventos'||(p.kind==='showcase')!==(status==='removed'))throw new RuleError('Publicação indisponível.');
  if(!this.db.prepare('UPDATE nyvox_community_posts SET status=? WHERE guild=? AND id=? AND status=?').run(status,g,id,'open').changes)throw new RuleError('Publicação já analisada.');
 }
 answer(g:string,id:string,u:string,value:number,now=Date.now()){
  const p=this.get(g,id);if(!p||p.kind!=='eventos'||!p.message||p.status!=='open'||p.expires<=now)throw new RuleError('Evento encerrado.');
  const options=JSON.parse(p.options) as string[];if(!Number.isInteger(value)||value<0||value>=options.length)throw new RuleError('Resposta inválida.');
  const old=this.db.prepare('SELECT value FROM nyvox_community_votes WHERE post=? AND user=?').get(id,u);
  if(old&&old.value!==value)throw new RuleError('Você já respondeu a este evento.');
  this.db.prepare('INSERT OR IGNORE INTO nyvox_community_votes VALUES (?,?,?)').run(id,u,value);
  return {correct:value===p.answer,reward:p.reward,repeat:Boolean(old)};
 }
 recent(g:string,k:'showcase'|'sugestoes',c:string){return this.db.prepare("SELECT * FROM nyvox_community_posts WHERE guild=? AND kind=? AND channel=? AND message IS NOT NULL AND status<>'removed' ORDER BY created DESC LIMIT 8").all(g,k,c) as Post[];}
 active(g:string,now=Date.now()){return this.db.prepare("SELECT * FROM nyvox_community_posts WHERE guild=? AND kind='eventos' AND status='open' AND message IS NOT NULL AND expires>? ORDER BY created DESC LIMIT 5").all(g,now) as Post[];}
 expired(now=Date.now()){return this.db.prepare("SELECT * FROM nyvox_community_posts WHERE kind='eventos' AND status='open' AND expires<=? LIMIT 50").all(now) as Post[];}
 closeEvent(g:string,id:string){this.db.prepare("UPDATE nyvox_community_posts SET status='closed' WHERE guild=? AND id=? AND kind='eventos'").run(g,id);}
}
