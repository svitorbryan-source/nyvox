import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {RuleError} from './economy.ts';
export const DAY=86400000;
export const dateKey=(now=Date.now())=>new Date(now-10800000).toISOString().slice(0,10);
export function periodStart(period:string,now=Date.now()){
 const d=new Date(now-10800000);d.setUTCHours(0,0,0,0);
 if(period==='semana')d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
 if(period==='mes')d.setUTCDate(1);
 return d.toISOString().slice(0,10);
}
export function birthdayDate(s:string){
 const m=/^(\d{1,2})\/(\d{1,2})$/.exec(s);if(!m)throw new RuleError('Use .aniversario DD/MM.');
 const day=Number(m[1]),month=Number(m[2]),d=new Date(Date.UTC(2000,month-1,day));
 if(d.getUTCDate()!==day||d.getUTCMonth()!==month-1)throw new RuleError('Data inválida.');
 return {day,month};
}
type Count={user:string,total:number};
type Reminder={id:string,guild:string,user:string,body:string,due:number,attempts:number};
type Birthday={guild:string,user:string,day:number,month:number,last:string|null};
export class SocialStore{
 private db:DatabaseSync;
 constructor(path:string){
 if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});
 this.db=new DatabaseSync(path);
 this.db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS social_afk(guild TEXT,user TEXT,reason TEXT,created INTEGER,PRIMARY KEY(guild,user)); CREATE TABLE IF NOT EXISTS social_rep(guild TEXT,giver TEXT,recipient TEXT,created INTEGER); CREATE INDEX IF NOT EXISTS social_rep_giver ON social_rep(guild,giver,created); CREATE INDEX IF NOT EXISTS social_rep_recipient ON social_rep(guild,recipient); CREATE TABLE IF NOT EXISTS social_chat(guild TEXT,user TEXT,day TEXT,total INTEGER,PRIMARY KEY(guild,user,day)); CREATE TABLE IF NOT EXISTS social_chat_seen(guild TEXT,id TEXT,created INTEGER,PRIMARY KEY(guild,id)); CREATE TABLE IF NOT EXISTS social_invites(guild TEXT,member TEXT,inviter TEXT,active INTEGER,PRIMARY KEY(guild,member)); CREATE TABLE IF NOT EXISTS social_birthdays(guild TEXT,user TEXT,day INTEGER,month INTEGER,last TEXT,PRIMARY KEY(guild,user)); CREATE TABLE IF NOT EXISTS social_reminders(id TEXT PRIMARY KEY,guild TEXT,user TEXT,body TEXT,due INTEGER,attempts INTEGER DEFAULT 0); CREATE TABLE IF NOT EXISTS social_config(guild TEXT,key TEXT,value TEXT,PRIMARY KEY(guild,key)); CREATE TABLE IF NOT EXISTS social_feedback(guild TEXT,user TEXT,created INTEGER,PRIMARY KEY(guild,user)); CREATE TABLE IF NOT EXISTS social_review_panel_aliases(guild TEXT NOT NULL,channel TEXT NOT NULL,message TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(guild,message));");
 }
 close(){this.db.close();}
 private tx<T>(fn:()=>T):T{this.db.exec('BEGIN IMMEDIATE');try{const r=fn();this.db.exec('COMMIT');return r;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 afk(g:string,u:string){return this.db.prepare('SELECT reason,created FROM social_afk WHERE guild=? AND user=?').get(g,u) as {reason:string,created:number}|undefined;}
 setAfk(g:string,u:string,reason:string,now=Date.now()){this.db.prepare('INSERT OR REPLACE INTO social_afk VALUES(?,?,?,?)').run(g,u,reason,now);}
 clearAfk(g:string,u:string){return this.db.prepare('DELETE FROM social_afk WHERE guild=? AND user=?').run(g,u).changes>0;}
 giveRep(g:string,u:string,v:string,now=Date.now()){
 if(u===v)throw new RuleError('Você não pode dar reputação a si mesmo.');
 return this.tx(()=>{const last=this.db.prepare('SELECT MAX(created) AS last FROM social_rep WHERE guild=? AND giver=?').get(g,u)?.last;
 if(typeof last==='number'&&now-last<DAY)throw new RuleError('Você poderá conceder reputação novamente <t:'+Math.ceil((last+DAY)/1000)+':R>.');
 if(this.db.prepare('SELECT 1 FROM social_rep WHERE guild=? AND giver=? AND recipient=? AND created>?').get(g,u,v,now-7*DAY))throw new RuleError('Você só pode reconhecer o mesmo membro uma vez a cada 7 dias.');
 this.db.prepare('INSERT INTO social_rep VALUES(?,?,?,?)').run(g,u,v,now);return this.rep(g,v);});
 }
 rep(g:string,u:string){return Number(this.db.prepare('SELECT COUNT(*) AS n FROM social_rep WHERE guild=? AND recipient=?').get(g,u)?.n??0);}
 rankRep(g:string){return this.db.prepare('SELECT recipient AS user,COUNT(*) AS total FROM social_rep WHERE guild=? GROUP BY recipient ORDER BY total DESC,user LIMIT 10').all(g) as Count[];}
 countChat(g:string,u:string,id:string,now=Date.now()){return this.tx(()=>{if(!this.db.prepare('INSERT OR IGNORE INTO social_chat_seen VALUES(?,?,?)').run(g,id,now).changes)return false;
 this.db.prepare('INSERT INTO social_chat VALUES(?,?,?,1) ON CONFLICT(guild,user,day) DO UPDATE SET total=total+1').run(g,u,dateKey(now));return true;});}
 rankChat(g:string,period:string,now=Date.now()){return this.db.prepare('SELECT user,SUM(total) AS total FROM social_chat WHERE guild=? AND day>=? AND day<=? GROUP BY user ORDER BY total DESC,user LIMIT 10').all(g,periodStart(period,now),dateKey(now)) as Count[];}
 chatToday(g:string,now=Date.now()){return Number(this.db.prepare('SELECT COALESCE(SUM(total),0) AS n FROM social_chat WHERE guild=? AND day=?').get(g,dateKey(now))?.n??0);}
 joined(g:string,m:string,u:string){if(m!==u)this.db.prepare('INSERT INTO social_invites VALUES(?,?,?,1) ON CONFLICT(guild,member) DO UPDATE SET active=1').run(g,m,u);}
 rejoined(g:string,m:string){this.db.prepare('UPDATE social_invites SET active=1 WHERE guild=? AND member=?').run(g,m);}
 left(g:string,m:string){this.db.prepare('UPDATE social_invites SET active=0 WHERE guild=? AND member=?').run(g,m);}
 invites(g:string,u:string){const r=this.db.prepare('SELECT COUNT(*) AS total,COALESCE(SUM(active),0) AS active FROM social_invites WHERE guild=? AND inviter=?').get(g,u)!;return {total:Number(r.total),active:Number(r.active)};}
 rankInvites(g:string){return this.db.prepare('SELECT inviter AS user,COUNT(*) AS total,SUM(active) AS active FROM social_invites WHERE guild=? GROUP BY inviter ORDER BY active DESC,total DESC,user LIMIT 10').all(g) as {user:string,total:number,active:number}[];}
 inviteHistory(g:string,u:string){return this.db.prepare('SELECT member,active FROM social_invites WHERE guild=? AND inviter=? ORDER BY active DESC,member DESC LIMIT 25').all(g,u) as {member:string,active:number}[];}
 setBirthday(g:string,u:string,day:number,month:number){birthdayDate(day+'/'+month);this.db.prepare('INSERT INTO social_birthdays VALUES(?,?,?,?,NULL) ON CONFLICT(guild,user) DO UPDATE SET day=excluded.day,month=excluded.month').run(g,u,day,month);}
 clearBirthday(g:string,u:string){this.db.prepare('DELETE FROM social_birthdays WHERE guild=? AND user=?').run(g,u);}
 birthdays(now=Date.now()){const key=dateKey(now),d=new Date(key+'T00:00:00Z');return this.db.prepare('SELECT * FROM social_birthdays WHERE day=? AND month=? AND (last IS NULL OR last<>?) LIMIT 100').all(d.getUTCDate(),d.getUTCMonth()+1,key) as Birthday[];}
 birthdayDone(g:string,u:string,now=Date.now()){this.db.prepare('UPDATE social_birthdays SET last=? WHERE guild=? AND user=?').run(dateKey(now),g,u);}
 reminder(id:string,g:string,u:string,body:string,due:number){if(Number(this.db.prepare('SELECT COUNT(*) AS n FROM social_reminders WHERE guild=? AND user=?').get(g,u)?.n)>=5)throw new RuleError('Limite de 5 lembretes ativos.');this.db.prepare('INSERT INTO social_reminders(id,guild,user,body,due) VALUES(?,?,?,?,?)').run(id,g,u,body,due);}
 due(now=Date.now()){return this.db.prepare('SELECT * FROM social_reminders WHERE due<=? ORDER BY due LIMIT 30').all(now) as Reminder[];}
 finish(id:string){this.db.prepare('DELETE FROM social_reminders WHERE id=?').run(id);}
 retry(id:string,now=Date.now()){this.db.prepare('UPDATE social_reminders SET attempts=attempts+1,due=? WHERE id=?').run(now+300000,id);}
 config(g:string,key:string){return (this.db.prepare('SELECT value FROM social_config WHERE guild=? AND key=?').get(g,key) as {value:string}|undefined)?.value;}
 configure(g:string,key:string,value:string){this.db.prepare('INSERT OR REPLACE INTO social_config VALUES(?,?,?)').run(g,key,value);}
 reviewPanel(g:string){const value=this.config(g,'reviewPanel');if(!value)return;const p=JSON.parse(value) as {channel:string,message:string};return p;}
 setReviewPanel(g:string,channel:string,message:string){this.configure(g,'reviewPanel',JSON.stringify({channel,message}));}
 rotateReviewPanel(g:string,channel:string,message:string,now=Date.now()){const old=this.reviewPanel(g);if(old&&old.channel===channel&&old.message!==message)this.db.prepare('INSERT OR REPLACE INTO social_review_panel_aliases VALUES(?,?,?,?)').run(g,old.channel,old.message,now+15*60_000);this.db.prepare('DELETE FROM social_review_panel_aliases WHERE expires<=?').run(now);this.setReviewPanel(g,channel,message);}
 reviewPanelValid(g:string,channel:string,message:string,now=Date.now()){const current=this.reviewPanel(g);if(current&&current.channel===channel&&current.message===message)return true;return Boolean(this.db.prepare('SELECT 1 FROM social_review_panel_aliases WHERE guild=? AND channel=? AND message=? AND expires>?').get(g,channel,message,now));}
 feedbackReady(g:string,u:string,now=Date.now()){const r=this.db.prepare('SELECT created FROM social_feedback WHERE guild=? AND user=?').get(g,u);return !r||now-Number(r.created)>=DAY;}
 feedbackMark(g:string,u:string,now=Date.now()){this.db.prepare('INSERT OR REPLACE INTO social_feedback VALUES(?,?,?)').run(g,u,now);}
 prune(now=Date.now()){this.db.prepare('DELETE FROM social_chat_seen WHERE created<?').run(now-2*DAY);this.db.prepare('DELETE FROM social_chat WHERE day<?').run(dateKey(now-62*DAY));}
}
