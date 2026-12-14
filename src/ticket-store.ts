import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {RuleError} from './economy.ts';
export const TOPICS=[
 {id:'suporte',name:'Suporte',emoji:'💬',description:'Dúvidas, erros e auxílio técnico'},
 {id:'compras',name:'Pagamento / VIP',emoji:'💳',description:'Pagamentos, benefícios e cobranças'},
 {id:'denuncia',name:'Denúncia',emoji:'🛡️',description:'Reporte um problema à equipe'},
 {id:'parceria',name:'Parcerias',emoji:'🤝',description:'Propostas de colaboração'},
 {id:'outros',name:'Outros assuntos',emoji:'📩',description:'Fale com a equipe sobre outro assunto'}
] as const;
export type TicketConfig={guild:string;role:string;category:string;panel:string;message:string};
export type TicketPriority='baixa'|'normal'|'alta'|'urgente';
export type Ticket={priority?:TicketPriority;id:string;guild:string;owner:string;role:string;category:string;topic:string;channel:string|null;status:'pending'|'open'|'closed';claimed:string|null;created:number;closed:number|null;closed_by:string|null};
export function topicFor(id:string){return TOPICS.find(t=>t.id===id);}
export function ticketActor(t:Ticket,user:string,staff:boolean,action:'claim'|'close'|'status'){
 if(action==='claim'?!staff:!staff&&t.owner!==user)throw new RuleError('Você não tem acesso a esta ação.');
}
export class TicketStore {
 private db:DatabaseSync;
 constructor(path:string){
  if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});
  this.db=new DatabaseSync(path);
  this.db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS nyvox_ticket_panel_banner(guild TEXT PRIMARY KEY,image BLOB NOT NULL); CREATE TABLE IF NOT EXISTS nyvox_ticket_ratings(guild TEXT NOT NULL,ticket TEXT NOT NULL,rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),PRIMARY KEY(guild,ticket)); CREATE TABLE IF NOT EXISTS nyvox_ticket_config(guild TEXT PRIMARY KEY,role TEXT NOT NULL,category TEXT NOT NULL,panel TEXT NOT NULL,message TEXT NOT NULL); CREATE TABLE IF NOT EXISTS nyvox_ticket_panel_aliases(guild TEXT NOT NULL,panel TEXT NOT NULL,message TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(guild,message)); CREATE TABLE IF NOT EXISTS nyvox_tickets(id TEXT PRIMARY KEY,guild TEXT NOT NULL,owner TEXT NOT NULL,role TEXT NOT NULL,category TEXT NOT NULL,topic TEXT NOT NULL,channel TEXT UNIQUE,status TEXT NOT NULL CHECK(status IN ('pending','open','closed')),claimed TEXT,created INTEGER NOT NULL,closed INTEGER,closed_by TEXT); CREATE UNIQUE INDEX IF NOT EXISTS nyvox_ticket_active ON nyvox_tickets(guild,owner) WHERE status IN ('pending','open'); CREATE INDEX IF NOT EXISTS nyvox_ticket_guild ON nyvox_tickets(guild,status,created); CREATE TABLE IF NOT EXISTS nyvox_ticket_ai_config(guild TEXT PRIMARY KEY,enabled INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS nyvox_ticket_ai(guild TEXT NOT NULL,id TEXT NOT NULL,consent INTEGER NOT NULL DEFAULT 0,count INTEGER NOT NULL DEFAULT 0,last_at INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(guild,id)); CREATE TABLE IF NOT EXISTS nyvox_ticket_ai_usage(day INTEGER PRIMARY KEY,count INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS nyvox_ticket_ai_guild_usage(guild TEXT NOT NULL,day INTEGER NOT NULL,count INTEGER NOT NULL,PRIMARY KEY(guild,day)); CREATE TABLE IF NOT EXISTS nyvox_ticket_ai_messages(id TEXT PRIMARY KEY,day INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS nyvox_ticket_knowledge(guild TEXT PRIMARY KEY,body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS nyvox_ticket_attachments(guild TEXT NOT NULL,id TEXT NOT NULL,enabled INTEGER NOT NULL,PRIMARY KEY(guild,id));");
  if(!this.db.prepare('PRAGMA table_info(nyvox_tickets)').all().some(c=>c.name==='priority'))this.db.exec("ALTER TABLE nyvox_tickets ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('baixa','normal','alta','urgente'))");
  if(!this.db.prepare('PRAGMA table_info(nyvox_ticket_ratings)').all().some(c=>c.name==='comment'))this.db.exec("ALTER TABLE nyvox_ticket_ratings ADD COLUMN comment TEXT NOT NULL DEFAULT ''");
 }
 close(){this.db.close();}
 banner(g:string){const row=this.db.prepare('SELECT image FROM nyvox_ticket_panel_banner WHERE guild=?').get(g) as {image:Uint8Array}|undefined;return row?Buffer.from(row.image):undefined;}
 saveBanner(g:string,image:Buffer){this.db.prepare('INSERT INTO nyvox_ticket_panel_banner VALUES (?,?) ON CONFLICT(guild) DO UPDATE SET image=excluded.image').run(g,image);}
 rate(g:string,u:string,n:number,now=Date.now()){
  if(!Number.isInteger(n)||n<1||n>5)throw new RuleError('Escolha uma nota de 1 a 5.');
  const t=this.db.prepare("SELECT * FROM nyvox_tickets WHERE guild=? AND owner=? AND status='closed' AND closed>=? ORDER BY closed DESC LIMIT 1").get(g,u,now-86400000) as Ticket|undefined;
  if(!t)throw new RuleError('Nenhum ticket encerrado nas últimas 24 horas.');
  return this.rateTicket(g,t.id,u,n,'',now);
 }
 ratingTarget(g:string,id:string,u:string,now=Date.now()){
  const t=this.get(g,id);
  if(!t||t.owner!==u||t.status!=='closed'||t.closed===null||t.closed<now-86400000)throw new RuleError('Avaliação indisponível ou expirada (24 horas).');
  if(this.db.prepare('SELECT 1 FROM nyvox_ticket_ratings WHERE guild=? AND ticket=?').get(g,id))throw new RuleError('Você já avaliou este atendimento.');
  return t;
 }
 rateTicket(g:string,id:string,u:string,n:number,comment='',now=Date.now()){
  if(!Number.isInteger(n)||n<1||n>5)throw new RuleError('Escolha uma nota de 1 a 5.');
  comment=comment.trim();
  if(comment.length>500)throw new RuleError('Use até 500 caracteres no comentário.');
  if(/\b(?:mfa\.[\w-]{20,}|sk-[\w-]{20,}|gsk_[\w-]{20,}|[\w-]{24,}\.[\w-]{6,}\.[\w-]{20,})\b/i.test(comment))throw new RuleError('Não inclua credenciais na avaliação.');
  const t=this.ratingTarget(g,id,u,now);
  if(!this.db.prepare('INSERT OR IGNORE INTO nyvox_ticket_ratings(guild,ticket,rating,comment) VALUES (?,?,?,?)').run(g,id,n,comment).changes)throw new RuleError('Você já avaliou este atendimento.');
  return t;
 }
 rating(g:string,id:string){return this.db.prepare('SELECT rating,comment FROM nyvox_ticket_ratings WHERE guild=? AND ticket=?').get(g,id) as {rating:number;comment:string}|undefined;}
 configs(){return this.db.prepare('SELECT * FROM nyvox_ticket_config').all() as TicketConfig[];}
 disableLegacyAI(){this.db.exec('UPDATE nyvox_ticket_ai_config SET enabled=0; UPDATE nyvox_ticket_ai SET consent=0; DELETE FROM nyvox_ticket_attachments;');}
 config(g:string){return this.db.prepare('SELECT * FROM nyvox_ticket_config WHERE guild=?').get(g) as TicketConfig|undefined;}
 panelMessageValid(g:string,panel:string,message:string,now=Date.now()){const current=this.config(g);if(current&&current.panel===panel&&current.message===message)return true;return Boolean(this.db.prepare('SELECT 1 FROM nyvox_ticket_panel_aliases WHERE guild=? AND panel=? AND message=? AND expires>?').get(g,panel,message,now));}
 rotatePanelMessage(c:TicketConfig,now=Date.now()){const old=this.config(c.guild);if(old&&old.panel===c.panel&&old.message!==c.message)this.db.prepare('INSERT OR REPLACE INTO nyvox_ticket_panel_aliases VALUES(?,?,?,?)').run(c.guild,old.panel,old.message,now+15*60_000);this.db.prepare('DELETE FROM nyvox_ticket_panel_aliases WHERE expires<=?').run(now);this.configure(c);}
 configure(c:TicketConfig){
  this.db.prepare('INSERT INTO nyvox_ticket_config VALUES (?,?,?,?,?) ON CONFLICT(guild) DO UPDATE SET role=excluded.role,category=excluded.category,panel=excluded.panel,message=excluded.message').run(c.guild,c.role,c.category,c.panel,c.message);
 }
 active(g:string,u:string){return this.db.prepare("SELECT * FROM nyvox_tickets WHERE guild=? AND owner=? AND status IN ('pending','open')").get(g,u) as Ticket|undefined;}
 get(g:string,id:string){return this.db.prepare('SELECT * FROM nyvox_tickets WHERE guild=? AND id=?').get(g,id) as Ticket|undefined;}
 byChannel(g:string,c:string){return this.db.prepare('SELECT * FROM nyvox_tickets WHERE guild=? AND channel=?').get(g,c) as Ticket|undefined;}
 list(g:string){return this.db.prepare("SELECT * FROM nyvox_tickets WHERE guild=? AND status IN ('pending','open') ORDER BY CASE priority WHEN 'urgente' THEN 0 WHEN 'alta' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,created ASC LIMIT 20").all(g) as Ticket[];}
 reserve(c:TicketConfig,u:string,topic:string,id:string,now=Date.now()){
  if(!topicFor(topic))throw new RuleError('Assunto inválido.');
  this.db.exec('BEGIN IMMEDIATE');
  try{
   if(this.active(c.guild,u))throw new RuleError('Você já tem um ticket ativo.');
   const count=Number(this.db.prepare("SELECT COUNT(*) AS n FROM nyvox_tickets WHERE guild=? AND status IN ('pending','open')").get(c.guild)?.n??0);
   if(count>=30)throw new RuleError('A central atingiu o limite de 30 tickets ativos. Tente mais tarde.');
   const last=this.db.prepare('SELECT created FROM nyvox_tickets WHERE guild=? AND owner=? ORDER BY created DESC LIMIT 1').get(c.guild,u);
   if(last&&now-Number(last.created)<60000)throw new RuleError('Aguarde um minuto entre atendimentos.');
   this.db.prepare("INSERT INTO nyvox_tickets(id,guild,owner,role,category,topic,status,created) VALUES (?,?,?,?,?,?,'pending',?)").run(id,c.guild,u,c.role,c.category,topic,now);
   this.db.exec('COMMIT');
   return this.get(c.guild,id)!;
  }catch(e){this.db.exec('ROLLBACK');throw e;}
 }
 attach(g:string,id:string,c:string){
  if(this.db.prepare("UPDATE nyvox_tickets SET channel=?,status='open' WHERE guild=? AND id=? AND status='pending'").run(c,g,id).changes!==1)throw new RuleError('Ticket indisponível.');
  return this.get(g,id)!;
 }
 claim(g:string,id:string,u:string){
  if(this.db.prepare("UPDATE nyvox_tickets SET claimed=? WHERE guild=? AND id=? AND status='open' AND claimed IS NULL").run(u,g,id).changes!==1)throw new RuleError('Ticket já assumido ou encerrado.');
  return this.get(g,id)!;
 }
 transfer(g:string,id:string,u:string){
  if(this.db.prepare("UPDATE nyvox_tickets SET claimed=? WHERE guild=? AND id=? AND status='open'").run(u,g,id).changes!==1)throw new RuleError('Ticket indisponível ou encerrado.');
  return this.get(g,id)!;
 }
 setPriority(g:string,id:string,priority:string){
  if(!['baixa','normal','alta','urgente'].includes(priority))throw new RuleError('Prioridade inválida.');
  if(this.db.prepare("UPDATE nyvox_tickets SET priority=? WHERE guild=? AND id=? AND status='open'").run(priority,g,id).changes!==1)throw new RuleError('Ticket indisponível ou encerrado.');
  return this.get(g,id)!;
 }
 finish(g:string,id:string,u:string,now=Date.now()){
  if(this.db.prepare("UPDATE nyvox_tickets SET status='closed',closed=?,closed_by=? WHERE guild=? AND id=? AND status IN ('pending','open')").run(now,u,g,id).changes!==1)throw new RuleError('Ticket já encerrado.');
  this.db.prepare('DELETE FROM nyvox_ticket_attachments WHERE guild=? AND id=?').run(g,id);
  return this.get(g,id)!;
 }
 // Only pending reservations with no confirmed channel may be discarded after reconciliation.
 discardPending(g:string,id:string,now=Date.now()){
  return this.db.prepare("DELETE FROM nyvox_tickets WHERE guild=? AND id=? AND status='pending' AND channel IS NULL AND created<=?").run(g,id,now-60000).changes===1;
 }
}
