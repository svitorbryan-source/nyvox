import {DatabaseSync} from 'node:sqlite';

export type ToolPanelKind='microbit'|'criarservidor'|'automation'|'cloud'|'rich'|'appbuilder'|'videoai'|'tools';
export type ToolPanelConfig={guild:string;kind:ToolPanelKind;channel:string;message:string};

export class ToolPanelStore {
 private db:DatabaseSync;
 constructor(path:string){
  this.db=new DatabaseSync(path);
  this.db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS nyvox_tool_panels(guild TEXT NOT NULL,kind TEXT NOT NULL,channel TEXT NOT NULL,message TEXT NOT NULL,PRIMARY KEY(guild,kind));");
 }
 get(guild:string,kind:ToolPanelKind){return this.db.prepare('SELECT guild,kind,channel,message FROM nyvox_tool_panels WHERE guild=? AND kind=?').get(guild,kind) as ToolPanelConfig|undefined;}
 configs(){return this.db.prepare('SELECT guild,kind,channel,message FROM nyvox_tool_panels').all() as ToolPanelConfig[];}
 set(guild:string,kind:ToolPanelKind,channel:string,message:string){this.db.prepare('INSERT INTO nyvox_tool_panels VALUES(?,?,?,?) ON CONFLICT(guild,kind) DO UPDATE SET channel=excluded.channel,message=excluded.message').run(guild,kind,channel,message);}
 close(){this.db.close();}
}
