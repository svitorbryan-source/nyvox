import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {RuleError} from './economy.ts';
export const TOPICS=[
 {id:'suporte',name:'Suporte geral',emoji:'💬',description:'Dúvidas e ajuda com o servidor'},
 {id:'compras',name:'Compras e serviços',emoji:'🛒',description:'Informações sobre pedidos e produtos'},
 {id:'denuncia',name:'Denúncia',emoji:'🛡️',description:'Reporte um problema à equipe'},
 {id:'parceria',name:'Parcerias',emoji:'🤝',description:'Propostas de colaboração'},
 {id:'outros',name:'Outros assuntos',emoji:'📩',description:'Fale com a equipe sobre outro assunto'}
] as const;
export type TicketConfig={guild:string;role:string;category:string;panel:string;message:string};
export type Ticket={id:string;guild:string;owner:string;role:string;category:string;topic:string;channel:string|null;status:'pending'|'open'|'closed';claimed:string|null;created:number;closed:number|null;closed_by:string|null};
export function topicFor(id:string){return TOPICS.find(t=>t.id===id);}
export function ticketActor(t:Ticket,user:string,staff:boolean,action:'claim'|'close'|'status'){
 if(action==='claim'?!staff:!staff&&t.owner!==user)throw new RuleError('Você não tem acesso a esta ação.');
}
export class TicketStore {
 private db:DatabaseSync;
 constructor(path:string){
  if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});
  this.db=new DatabaseSync(path);
  this.db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS nyvox_ticket_config(guild TEXT PRIMARY KEY,role TEXT NOT NULL,category TEXT NOT NULL,panel TEXT NOT NULL,message TEXT NOT NULL); CREATE TABLE IF NOT EXISTS nyvox_tickets(id TEXT PRIMARY KEY,guild TEXT NOT NULL,owner TEXT NOT NULL,role TEXT NOT NULL,category TEXT NOT NULL,topic TEXT NOT NULL,channel TEXT UNIQUE,status TEXT NOT NULL CHECK(status IN ('pending','open','closed')),claimed TEXT,created INTEGER NOT NULL,closed INTEGER,closed_by TEXT); CREATE UNIQUE INDEX IF NOT EXISTS nyvox_ticket_active ON nyvox_tickets(guild,owner) WHERE status IN ('pending','open'); CREATE INDEX IF NOT EXISTS nyvox_ticket_guild ON nyvox_tickets(guild,status,created); CREATE TABLE IF NOT EXISTS nyvox_ticket_ai_config(guild TEXT PRIMARY KEY,enabled INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS nyvox_ticket_ai(guild TEXT NOT NULL,id TEXT NOT NULL,consent INTEGER NOT NULL DEFAULT 0,count INTEGER NOT NULL DEFAULT 0,last_at INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(guild,id)); CREATE TABLE IF NOT EXISTS nyvox_ticket_ai_usage(day INTEGER PRIMARY KEY,count INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS nyvox_ticket_ai_guild_usage(guild TEXT NOT NULL,day INTEGER NOT NULL,count INTEGER NOT NULL,PRIMARY KEY(guild,day)); CREATE TABLE IF NOT EXISTS nyvox_ticket_ai_messages(id TEXT PRIMARY KEY,day INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS nyvox_ticket_knowledge(guild TEXT PRIMARY KEY,body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS nyvox_ticket_attachments(guild TEXT NOT NULL,id TEXT NOT NULL,enabled INTEGER NOT NULL,PRIMARY KEY(guild,id));");
 }
 close(){this.db.close();}
 knowledge(g:string){return String(this.db.prepare('SELECT body FROM nyvox_ticket_knowledge WHERE guild=?').get(g)?.body??'');}
 setKnowledge(g:string,body:string){
  const b=body.trim();
  if(b.length>2500)throw new RuleError('A base pode ter até 2500 caracteres.');
  if(!b){this.db.prepare('DELETE FROM nyvox_ticket_knowledge WHERE guild=?').run(g);return;}
  this.db.prepare('INSERT INTO nyvox_ticket_knowledge VALUES (?,?) ON CONFLICT(guild) DO UPDATE SET body=excluded.body').run(g,b);
 }
 attachmentsAllowed(t:Ticket){return this.aiAllowed(t)&&Boolean(this.db.prepare('SELECT enabled FROM nyvox_ticket_attachments WHERE guild=? AND id=? AND enabled=1').get(t.guild,t.id));}
 setAttachments(g:string,id:string,user:string,on:boolean){
  const t=this.get(g,id);if(!t||t.owner!==user||t.status!=='open'||on&&!this.aiAllowed(t))throw new RuleError('Somente o solicitante de um ticket com IA pode autorizar anexos.');
  this.db.prepare('INSERT INTO nyvox_ticket_attachments VALUES (?,?,?) ON CONFLICT(guild,id) DO UPDATE SET enabled=excluded.enabled').run(g,id,Number(on));
 }
 aiEnabled(g:string){return Boolean(this.db.prepare('SELECT enabled FROM nyvox_ticket_ai_config WHERE guild=? AND enabled=1').get(g));}
 setAI(g:string,on:boolean){this.db.prepare('INSERT INTO nyvox_ticket_ai_config VALUES (?,?) ON CONFLICT(guild) DO UPDATE SET enabled=excluded.enabled').run(g,Number(on));if(!on){this.db.prepare('UPDATE nyvox_ticket_ai SET consent=0 WHERE guild=?').run(g);this.db.prepare('DELETE FROM nyvox_ticket_attachments WHERE guild=?').run(g);}}
 aiAllowed(t:Ticket){return t.status==='open'&&!t.claimed&&t.topic==='suporte'&&this.aiEnabled(t.guild)&&Boolean(this.db.prepare('SELECT consent FROM nyvox_ticket_ai WHERE guild=? AND id=? AND consent=1').get(t.guild,t.id));}
 consent(g:string,id:string,user:string,on:boolean){
  const t=this.get(g,id);
  if(!t||t.owner!==user||t.status!=='open'||t.claimed||t.topic!=='suporte'||on&&!this.aiEnabled(g))throw new RuleError('IA indisponível neste atendimento.');
  this.db.prepare('INSERT INTO nyvox_ticket_ai(guild,id,consent) VALUES (?,?,?) ON CONFLICT(guild,id) DO UPDATE SET consent=excluded.consent').run(g,id,Number(on));
  if(!on)this.db.prepare('DELETE FROM nyvox_ticket_attachments WHERE guild=? AND id=?').run(g,id);
 }
 aiPermit(g:string,id:string,user:string,message:string,now=Date.now()){
  this.db.exec('BEGIN IMMEDIATE');
  try{
   const t=this.get(g,id),r=this.db.prepare('SELECT count,last_at FROM nyvox_ticket_ai WHERE guild=? AND id=?').get(g,id);
   if(!t||t.owner!==user||!this.aiAllowed(t)||!r||Number(r.count)>=40||Number(r.last_at)>now-3000){this.db.exec('COMMIT');return false;}
   const day=Math.floor(now/86400000);
   const usage=Number(this.db.prepare('SELECT count FROM nyvox_ticket_ai_usage WHERE day=?').get(day)?.count??0);
   const guildUsage=Number(this.db.prepare('SELECT count FROM nyvox_ticket_ai_guild_usage WHERE guild=? AND day=?').get(g,day)?.count??0);
   if(usage>=150||guildUsage>=60){this.db.exec('COMMIT');return false;}
   if(!this.db.prepare('INSERT OR IGNORE INTO nyvox_ticket_ai_messages VALUES (?,?)').run(message,day).changes){this.db.exec('COMMIT');return false;}
   this.db.prepare('UPDATE nyvox_ticket_ai SET count=count+1,last_at=? WHERE guild=? AND id=?').run(now,g,id);
   this.db.prepare('INSERT INTO nyvox_ticket_ai_usage VALUES (?,1) ON CONFLICT(day) DO UPDATE SET count=count+1').run(day);
   this.db.prepare('INSERT INTO nyvox_ticket_ai_guild_usage VALUES (?,?,1) ON CONFLICT(guild,day) DO UPDATE SET count=count+1').run(g,day);
   this.db.prepare('DELETE FROM nyvox_ticket_ai_messages WHERE day<?').run(day-1);
   this.db.prepare('DELETE FROM nyvox_ticket_ai_usage WHERE day<?').run(day-1);
   this.db.prepare('DELETE FROM nyvox_ticket_ai_guild_usage WHERE day<?').run(day-1);
   this.db.exec('COMMIT');return true;
  }catch(e){this.db.exec('ROLLBACK');throw e;}
 }
 config(g:string){return this.db.prepare('SELECT * FROM nyvox_ticket_config WHERE guild=?').get(g) as TicketConfig|undefined;}
 configure(c:TicketConfig){
  this.db.prepare('INSERT INTO nyvox_ticket_config VALUES (?,?,?,?,?) ON CONFLICT(guild) DO UPDATE SET role=excluded.role,category=excluded.category,panel=excluded.panel,message=excluded.message').run(c.guild,c.role,c.category,c.panel,c.message);
 }
 active(g:string,u:string){return this.db.prepare("SELECT * FROM nyvox_tickets WHERE guild=? AND owner=? AND status IN ('pending','open')").get(g,u) as Ticket|undefined;}
 get(g:string,id:string){return this.db.prepare('SELECT * FROM nyvox_tickets WHERE guild=? AND id=?').get(g,id) as Ticket|undefined;}
 byChannel(g:string,c:string){return this.db.prepare('SELECT * FROM nyvox_tickets WHERE guild=? AND channel=?').get(g,c) as Ticket|undefined;}
 list(g:string){return this.db.prepare("SELECT * FROM nyvox_tickets WHERE guild=? AND status IN ('pending','open') ORDER BY created DESC LIMIT 20").all(g) as Ticket[];}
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
 resumeAI(g:string,id:string){
  const t=this.get(g,id);
  if(!t||t.status!=='open'||t.topic!=='suporte'||!this.aiEnabled(g)||!this.db.prepare('SELECT consent FROM nyvox_ticket_ai WHERE guild=? AND id=? AND consent=1').get(g,id))throw new RuleError('A IA precisa estar habilitada e autorizada pelo solicitante neste ticket.');
  this.db.prepare("UPDATE nyvox_tickets SET claimed=NULL WHERE guild=? AND id=? AND status='open'").run(g,id);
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
