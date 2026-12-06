import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {RuleError} from './economy.ts';
import type {AppDraft,AppSpec} from './app-render.ts';
const TTL=7*24*3600*1000;
export class AppStore{
 private db:DatabaseSync;
 constructor(path:string){this.db=new DatabaseSync(path);this.db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS nyvox_apps(id TEXT PRIMARY KEY,guild TEXT NOT NULL,actor TEXT NOT NULL,name TEXT NOT NULL,icon TEXT NOT NULL,spec TEXT NOT NULL,revision INTEGER NOT NULL,updated INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS nyvox_apps_actor ON nyvox_apps(guild,actor,updated);');}
 close(){this.db.close();}
 private prune(){this.db.prepare('DELETE FROM nyvox_apps WHERE updated<?').run(Date.now()-TTL);}
 private decode(x:unknown):AppDraft|undefined{if(!x)return undefined;const r=x as {id:string;name:string;icon:string;spec:string;revision:number};return {id:r.id,name:r.name,icon:r.icon,spec:JSON.parse(r.spec),revision:r.revision};}
 list(g:string,u:string){this.prune();return this.db.prepare('SELECT id,name,revision FROM nyvox_apps WHERE guild=? AND actor=? ORDER BY updated DESC LIMIT 3').all(g,u) as {id:string;name:string;revision:number}[];}
 get(g:string,u:string,id:string){this.prune();return this.decode(this.db.prepare('SELECT * FROM nyvox_apps WHERE guild=? AND actor=? AND id=?').get(g,u,id));}
 capacity(g:string,u:string){this.prune();if(this.list(g,u).length>=3)throw new RuleError('Você já tem três projetos. Exclua um para criar outro.');const n=this.db.prepare('SELECT COUNT(*) AS n FROM nyvox_apps').get() as {n:number};if(n.n>=500)throw new RuleError('Limite de projetos atingido. Tente novamente mais tarde.');}
 create(g:string,u:string,name:string,icon:string,spec:AppSpec){this.capacity(g,u);const id=randomUUID();this.db.prepare('INSERT INTO nyvox_apps VALUES(?,?,?,?,?,?,?,?)').run(id,g,u,name,icon,JSON.stringify(spec),1,Date.now());return {id,name,icon,spec,revision:1};}
 revise(g:string,u:string,id:string,revision:number,name:string,icon:string,spec:AppSpec){const r=this.db.prepare('UPDATE nyvox_apps SET name=?,icon=?,spec=?,revision=revision+1,updated=? WHERE guild=? AND actor=? AND id=? AND revision=? AND updated>=?').run(name,icon,JSON.stringify(spec),Date.now(),g,u,id,revision,Date.now()-TTL);if(!r.changes)throw new RuleError('Projeto alterado ou expirado. Abra Meus projetos.');return {id,name,icon,spec,revision:revision+1};}
 remove(g:string,u:string,id:string,revision:number){return Boolean(this.db.prepare('DELETE FROM nyvox_apps WHERE guild=? AND actor=? AND id=? AND revision=?').run(g,u,id,revision).changes);}
}
