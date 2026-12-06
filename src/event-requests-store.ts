import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {RuleError} from './economy.ts';
import {cleanText} from './community-store.ts';
export type EventRequest={id:string;guild:string;actor:string;title:string;body:string;prize:string;notes:string;created:number;status:'pending'|'approved'|'rejected'|'closed';review_channel:string;review_message:string|null;public_channel:string|null;public_message:string|null;reviewer:string|null;decided:number|null;sent_dm:number;decision_dm:number};
export class EventRequests{
 private db:DatabaseSync;
 constructor(path:string){this.db=new DatabaseSync(path);this.db.exec("PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS nyvox_event_review(guild TEXT PRIMARY KEY,channel TEXT NOT NULL); CREATE TABLE IF NOT EXISTS nyvox_event_requests(id TEXT PRIMARY KEY,guild TEXT NOT NULL,actor TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,prize TEXT NOT NULL,notes TEXT NOT NULL,created INTEGER NOT NULL,status TEXT NOT NULL,review_channel TEXT NOT NULL,review_message TEXT,public_channel TEXT,public_message TEXT,reviewer TEXT,decided INTEGER,sent_dm INTEGER NOT NULL DEFAULT 0,decision_dm INTEGER NOT NULL DEFAULT 0); CREATE INDEX IF NOT EXISTS nyvox_event_requests_actor ON nyvox_event_requests(guild,actor,created); CREATE TABLE IF NOT EXISTS nyvox_event_attendees(request TEXT NOT NULL,user TEXT NOT NULL,PRIMARY KEY(request,user),FOREIGN KEY(request) REFERENCES nyvox_event_requests(id) ON DELETE CASCADE);");}
 close(){this.db.close();}
 review(g:string){return this.db.prepare('SELECT channel FROM nyvox_event_review WHERE guild=?').get(g)?.channel as string|undefined;}
 configure(g:string,c:string){if(this.review(g)!==c&&this.db.prepare("SELECT 1 FROM nyvox_event_requests WHERE guild=? AND status='pending'").get(g))throw new RuleError('Analise as solicitações pendentes antes de trocar o canal.');this.db.prepare('INSERT INTO nyvox_event_review VALUES (?,?) ON CONFLICT(guild) DO UPDATE SET channel=excluded.channel').run(g,c);}
 get(g:string,id:string){return this.db.prepare('SELECT * FROM nyvox_event_requests WHERE guild=? AND id=?').get(g,id) as EventRequest|undefined;}
 submit(g:string,u:string,title:string,body:string,prize:string,notes:string,now=Date.now()){
  const channel=this.review(g);if(!channel)throw new RuleError('A equipe ainda não configurou a análise de eventos.');
  title=cleanText(title,70);body=cleanText(body,900);prize=cleanText(prize,150);notes=notes.trim()?cleanText(notes,400):'';
  if(this.db.prepare("SELECT 1 FROM nyvox_event_requests WHERE guild=? AND actor=? AND (status='pending' OR created>?)").get(g,u,now-600000))throw new RuleError('Você já tem um pedido em análise ou enviou um recentemente.');
  if(Number(this.db.prepare("SELECT COUNT(*) AS n FROM nyvox_event_requests WHERE guild=? AND status='pending'").get(g)?.n)>=100)throw new RuleError('Fila de análise cheia. Tente novamente depois.');
  const id=randomBytes(8).toString('hex');
  this.db.prepare("INSERT INTO nyvox_event_requests(id,guild,actor,title,body,prize,notes,created,status,review_channel) VALUES (?,?,?,?,?,?,?,?,'pending',?)").run(id,g,u,title,body,prize,notes,now,channel);
  return this.get(g,id)!;
 }
 reviewPosted(g:string,id:string,m:string){this.db.prepare('UPDATE nyvox_event_requests SET review_message=? WHERE guild=? AND id=? AND review_message IS NULL').run(m,g,id);}
 decide(g:string,id:string,u:string,status:'approved'|'rejected',channel:string|null,now=Date.now()){
  if(status==='approved'&&!channel)throw new RuleError('Publique primeiro o painel .eventos.');
  const r=this.db.prepare("UPDATE nyvox_event_requests SET status=?,reviewer=?,decided=?,public_channel=? WHERE guild=? AND id=? AND status='pending' AND review_message IS NOT NULL").run(status,u,now,channel,g,id);
  if(!r.changes)throw new RuleError('Solicitação já analisada ou indisponível.');return this.get(g,id)!;
 }
 publicPosted(g:string,id:string,m:string){this.db.prepare('UPDATE nyvox_event_requests SET public_message=? WHERE guild=? AND id=? AND public_message IS NULL').run(m,g,id);}
 dm(g:string,id:string,stage:'sent'|'decision',ok:boolean){const col=stage==='sent'?'sent_dm':'decision_dm';this.db.prepare('UPDATE nyvox_event_requests SET '+col+'=? WHERE guild=? AND id=? AND '+col+'=0').run(ok?1:-1,g,id);}
 mine(g:string,u:string){return this.db.prepare('SELECT * FROM nyvox_event_requests WHERE guild=? AND actor=? ORDER BY created DESC LIMIT 8').all(g,u) as EventRequest[];}
 active(g:string){return this.db.prepare("SELECT * FROM nyvox_event_requests WHERE guild=? AND status='approved' AND public_message IS NOT NULL ORDER BY decided DESC LIMIT 5").all(g) as EventRequest[];}
 work(){return this.db.prepare("SELECT * FROM nyvox_event_requests WHERE (status='pending' AND review_message IS NULL) OR (review_message IS NOT NULL AND sent_dm=0) OR (status IN ('approved','rejected','closed') AND decision_dm=0) OR (status='approved' AND public_message IS NULL) ORDER BY created LIMIT 30").all() as EventRequest[];}
 count(id:string){return Number(this.db.prepare('SELECT COUNT(*) AS n FROM nyvox_event_attendees WHERE request=?').get(id)?.n??0);}
 join(g:string,id:string,u:string){const r=this.get(g,id);if(!r||r.status!=='approved'||!r.public_message)throw new RuleError('Inscrições encerradas.');const old=this.db.prepare('DELETE FROM nyvox_event_attendees WHERE request=? AND user=?').run(id,u);if(old.changes)return false;if(this.count(id)>=1000)throw new RuleError('Evento lotado.');this.db.prepare('INSERT INTO nyvox_event_attendees VALUES (?,?)').run(id,u);return true;}
 end(g:string,id:string){if(!this.db.prepare("UPDATE nyvox_event_requests SET status='closed' WHERE guild=? AND id=? AND status='approved' AND public_message IS NOT NULL").run(g,id).changes)throw new RuleError('Evento indisponível.');}
}
