import { DatabaseSync } from 'node:sqlite';
import { randomInt } from 'node:crypto';
import { RuleError } from './economy.ts';
export type Giveaway={id:string;guild_id:string;channel_id:string;host_id:string;prize:string;ends_at:number;closed:number;winner:string|null;announced:number;next_attempt:number};
export class Giveaways {
  private db:DatabaseSync;
  constructor(path:string){
    this.db=new DatabaseSync(path);
    this.db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS giveaways(
        id TEXT PRIMARY KEY,guild_id TEXT NOT NULL,channel_id TEXT NOT NULL,host_id TEXT NOT NULL,
        prize TEXT NOT NULL,ends_at INTEGER NOT NULL,closed INTEGER NOT NULL DEFAULT 0,
        winner TEXT,announced INTEGER NOT NULL DEFAULT 0,next_attempt INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS giveaway_entries(
        giveaway_id TEXT NOT NULL,user_id TEXT NOT NULL,PRIMARY KEY(giveaway_id,user_id),
        FOREIGN KEY(giveaway_id) REFERENCES giveaways(id));
      CREATE TABLE IF NOT EXISTS giveaway_posts(
        giveaway_id TEXT PRIMARY KEY,message_id TEXT NOT NULL,
        FOREIGN KEY(giveaway_id) REFERENCES giveaways(id));
      CREATE TABLE IF NOT EXISTS giveaway_settings(giveaway_id TEXT PRIMARY KEY,winner_count INTEGER NOT NULL DEFAULT 1,FOREIGN KEY(giveaway_id) REFERENCES giveaways(id));
      CREATE TABLE IF NOT EXISTS giveaway_winners(giveaway_id TEXT NOT NULL,user_id TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(giveaway_id,user_id),FOREIGN KEY(giveaway_id) REFERENCES giveaways(id));
      CREATE INDEX IF NOT EXISTS giveaway_due ON giveaways(announced,next_attempt,ends_at);
      CREATE INDEX IF NOT EXISTS giveaway_guild ON giveaways(guild_id,closed,ends_at);`);
  }
  close(){this.db.close();}
  private tx<T>(fn:()=>T):T{this.db.exec('BEGIN IMMEDIATE');try{const r=fn();this.db.exec('COMMIT');return r;}catch(e){this.db.exec('ROLLBACK');throw e;}}
  get(g:string,id:string):Giveaway|undefined{return this.db.prepare('SELECT * FROM giveaways WHERE guild_id=? AND id=?').get(g,id) as Giveaway|undefined;}
  create(g:string,c:string,host:string,id:string,prize:string,minutes:number,now=Date.now()){
    if(!Number.isInteger(minutes)||minutes<1||minutes>10080)throw new RuleError('Escolha uma duração entre 1 minuto e 7 dias.');
    return this.createAt(g,c,host,id,prize,now+minutes*60000,now);
  }
  createAt(g:string,c:string,host:string,id:string,prize:string,endsAt:number,now=Date.now(),winners=1){
    if(!Number.isInteger(winners)||winners<1||winners>10)throw new RuleError('Escolha de 1 a 10 vencedores.');
    prize=prize.trim();
    if(!prize||prize.length>100||!Number.isSafeInteger(endsAt)||endsAt<=now||endsAt-now>604800000)throw new RuleError('Informe um prêmio de até 100 caracteres e encerramento nos próximos 7 dias.');
    return this.tx(()=>{
      const active=Number(this.db.prepare('SELECT COUNT(*) AS n FROM giveaways WHERE guild_id=? AND closed=0 AND ends_at>?').get(g,now)?.n??0);
      if(active>=5) throw new RuleError('Limite de 5 sorteios ativos neste servidor.');
      this.db.prepare('INSERT INTO giveaways(id,guild_id,channel_id,host_id,prize,ends_at) VALUES (?,?,?,?,?,?)').run(id,g,c,host,prize,endsAt);
      this.db.prepare('INSERT INTO giveaway_settings VALUES (?,?)').run(id,winners);
      return this.get(g,id)!;
    });
  }
  attach(id:string,messageId:string){this.db.prepare('INSERT INTO giveaway_posts VALUES (?,?) ON CONFLICT(giveaway_id) DO UPDATE SET message_id=excluded.message_id').run(id,messageId);}
  post(id:string):string|undefined {const r=this.db.prepare('SELECT message_id FROM giveaway_posts WHERE giveaway_id=?').get(id);return r?String(r.message_id):undefined;}
  active(g:string,now=Date.now()):Giveaway[]{return this.db.prepare('SELECT * FROM giveaways WHERE guild_id=? AND closed=0 AND ends_at>? ORDER BY ends_at LIMIT 10').all(g,now) as Giveaway[];}
  count(id:string){return Number(this.db.prepare('SELECT COUNT(*) AS n FROM giveaway_entries WHERE giveaway_id=?').get(id)?.n??0);}
  join(g:string,id:string,u:string,now=Date.now()){
    return this.tx(()=>{
      const row=this.get(g,id);
      if(!row||row.closed||row.ends_at<=now) throw new RuleError('Sorteio inexistente ou encerrado.');
      if(row.host_id===u) throw new RuleError('O organizador não pode participar do próprio sorteio.');
      if(this.count(id)>=10000) throw new RuleError('Limite de participantes atingido.');
      if(!this.db.prepare('INSERT OR IGNORE INTO giveaway_entries VALUES (?,?)').run(id,u).changes) throw new RuleError('Você já está participando.');
      return this.count(id);
    });
  }
  rerollable(g:string):Giveaway[]{
    return this.db.prepare(`SELECT * FROM giveaways x WHERE guild_id=? AND closed=1 AND announced=1 AND winner IS NOT NULL
      AND EXISTS(SELECT 1 FROM giveaway_entries e WHERE e.giveaway_id=x.id AND e.user_id<>x.winner AND NOT EXISTS(SELECT 1 FROM giveaway_winners w WHERE w.giveaway_id=x.id AND w.user_id=e.user_id))
      ORDER BY ends_at DESC LIMIT 20`).all(g) as Giveaway[];
  }
  winnerCount(id:string){return Number(this.db.prepare('SELECT winner_count FROM giveaway_settings WHERE giveaway_id=?').get(id)?.winner_count??1);}
  winners(g:string,id:string):string[]{
    const row=this.get(g,id);if(!row)return [];
    const list=this.db.prepare('SELECT user_id FROM giveaway_winners WHERE giveaway_id=? AND active=1 ORDER BY user_id').all(id).map(x=>String(x.user_id));
    return list.length?list:row.winner?[row.winner]:[];
  }
  endEarly(g:string,id:string,now=Date.now()){
    return this.tx(()=>{const row=this.get(g,id);if(!row||row.closed)throw new RuleError('Sorteio inexistente ou encerrado.');
      this.db.prepare('UPDATE giveaways SET ends_at=? WHERE guild_id=? AND id=?').run(Math.min(row.ends_at,now),g,id);
    });
  }
  reroll(g:string,id:string){
    return this.tx(()=>{
      const row=this.get(g,id);
      if(!row||!row.closed||!row.announced||!row.winner)throw new RuleError('O sorteio precisa estar encerrado, anunciado e ter um vencedor.');
      // Migrate a winner from a pre-v0.3 draw before excluding past winners.
      this.db.prepare('INSERT OR IGNORE INTO giveaway_winners(giveaway_id,user_id) VALUES (?,?)').run(id,row.winner);
      const pool=this.db.prepare('SELECT user_id FROM giveaway_entries WHERE giveaway_id=? AND user_id NOT IN (SELECT user_id FROM giveaway_winners WHERE giveaway_id=?) ORDER BY user_id').all(id,id);
      if(!pool.length)throw new RuleError('Não existem novos participantes elegíveis.');
      const current=this.winners(g,id);
      const replacement=String(pool[randomInt(pool.length)].user_id);
      this.db.prepare('UPDATE giveaway_winners SET active=0 WHERE giveaway_id=? AND user_id=?').run(id,current[0]);
      this.db.prepare('INSERT INTO giveaway_winners(giveaway_id,user_id) VALUES (?,?)').run(id,replacement);
      this.db.prepare('UPDATE giveaways SET winner=? WHERE id=?').run(replacement,id);
      return replacement;
    });
  }
  due(now=Date.now()):Giveaway[]{
    return this.db.prepare('SELECT * FROM giveaways WHERE announced=0 AND ends_at<=? AND next_attempt<=? ORDER BY ends_at LIMIT 10').all(now,now) as Giveaway[];
  }
  finish(g:string,id:string,now=Date.now()):Giveaway{
    return this.tx(()=>{
      const row=this.get(g,id);
      if(!row||row.ends_at>now) throw new RuleError('Sorteio não está encerrado.');
      if(row.closed) return row;
      const pool=this.db.prepare('SELECT user_id FROM giveaway_entries WHERE giveaway_id=? ORDER BY user_id').all(id).map(x=>String(x.user_id));
      const selected:string[]=[];
      while(pool.length&&selected.length<this.winnerCount(id)){selected.push(pool.splice(randomInt(pool.length),1)[0]);}
      for(const u of selected)this.db.prepare('INSERT INTO giveaway_winners(giveaway_id,user_id) VALUES (?,?)').run(id,u);
      const winner=selected[0]??null;
      this.db.prepare('UPDATE giveaways SET closed=1,winner=? WHERE id=?').run(winner,id);
      return this.get(g,id)!;
    });
  }
  announced(id:string){this.db.prepare('UPDATE giveaways SET announced=1 WHERE id=?').run(id);}
  retry(id:string,now=Date.now()){this.db.prepare('UPDATE giveaways SET next_attempt=? WHERE id=?').run(now+300000,id);}
}
