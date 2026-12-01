import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const DAILY_REWARD = 100;
export const DAY = 86_400_000;
const MAX_BALANCE = 1_000_000_000_000;
export const SHOP = [
  { id: 'estrela', name: '⭐ Estrela', price: 250 },
  { id: 'raio', name: '⚡ Raio', price: 500 },
  { id: 'diamante', name: '💎 Diamante', price: 1000 },
  { id: 'lua', name: '🌙 Lua', price: 350 },
  { id: 'galaxia', name: '🌌 Galáxia', price: 1500 },
  { id: 'coroa', name: '👑 Coroa', price: 2500 },
  { id: 'cometa', name: '☄️ Cometa', price: 750 },
  { id: 'eclipse', name: '🌑 Eclipse', price: 2000 },
  { id: 'nyvox', name: '💜 Nyvox', price: 5000 },
] as const;
export class RuleError extends Error {}
type Account = { balance: number; last_daily: number | null; badge: string | null };
type Rank = { user_id: string; balance: number };

export class Economy {
  private db: DatabaseSync;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS accounts (
        guild_id TEXT NOT NULL, user_id TEXT NOT NULL,
        balance INTEGER NOT NULL DEFAULT 0 CHECK(balance BETWEEN 0 AND 1000000000000),
        last_daily INTEGER, badge TEXT, PRIMARY KEY(guild_id,user_id));
      CREATE TABLE IF NOT EXISTS inventory (
        guild_id TEXT NOT NULL, user_id TEXT NOT NULL, item_id TEXT NOT NULL,
        PRIMARY KEY(guild_id,user_id,item_id),
        FOREIGN KEY(guild_id,user_id) REFERENCES accounts(guild_id,user_id));
      CREATE TABLE IF NOT EXISTS operations (id TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS rewards (
        guild_id TEXT NOT NULL,user_id TEXT NOT NULL,kind TEXT NOT NULL,last_at INTEGER NOT NULL,
        PRIMARY KEY(guild_id,user_id,kind));
      CREATE TABLE IF NOT EXISTS progression(
        guild_id TEXT NOT NULL,user_id TEXT NOT NULL,bank INTEGER NOT NULL DEFAULT 0 CHECK(bank BETWEEN 0 AND 1000000000000),
        xp INTEGER NOT NULL DEFAULT 0,bio TEXT NOT NULL DEFAULT '',last_activity INTEGER NOT NULL DEFAULT 0,
        day INTEGER NOT NULL DEFAULT -1,activity INTEGER NOT NULL DEFAULT 0,mission_claimed INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(guild_id,user_id));
      CREATE TABLE IF NOT EXISTS notice_audit(id TEXT PRIMARY KEY,guild_id TEXT NOT NULL,user_id TEXT NOT NULL,action TEXT NOT NULL,created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS alert_channels(guild_id TEXT PRIMARY KEY,channel_id TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS alert_seen(guild_id TEXT NOT NULL,url TEXT NOT NULL,PRIMARY KEY(guild_id,url));
      CREATE TABLE IF NOT EXISTS alert_initialized(guild_id TEXT PRIMARY KEY);
      CREATE INDEX IF NOT EXISTS ranking_idx ON accounts(guild_id,balance DESC,user_id);`);
  }
  close() { this.db.close(); }
  private transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  private ensure(g: string, u: string) {
    this.db.prepare('INSERT OR IGNORE INTO accounts(guild_id,user_id) VALUES (?,?)').run(g,u);
  }
  private once(id: string) {
    if (this.db.prepare('INSERT OR IGNORE INTO operations(id) VALUES (?)').run(id).changes === 0)
      throw new RuleError('Esta operação já foi processada.');
  }
  profile(g: string, u: string): Account {
    const row = this.db.prepare('SELECT balance,last_daily,badge FROM accounts WHERE guild_id=? AND user_id=?').get(g,u);
    return (row as Account | undefined) ?? {balance:0,last_daily:null,badge:null};
  }
  daily(g: string, u: string, now = Date.now()) {
    return this.transaction(() => {
      this.ensure(g,u); const a = this.profile(g,u);
      if (a.last_daily !== null && now < a.last_daily + DAY) return { ok: false, next: a.last_daily + DAY };
      if (a.balance > MAX_BALANCE - DAILY_REWARD) throw new RuleError('Limite de saldo atingido.');
      this.db.prepare('UPDATE accounts SET balance=balance+?,last_daily=? WHERE guild_id=? AND user_id=?').run(DAILY_REWARD,now,g,u);
      return { ok:true, next:now+DAY };
    });
  }
  reward(g:string,u:string,kind:'trabalho'|'semanal',now=Date.now()) {
    const [amount,cooldown]=kind==='trabalho'?[50,3_600_000]:[350,7*DAY];
    return this.transaction(()=>{
      this.ensure(g,u);
      const row=this.db.prepare('SELECT last_at FROM rewards WHERE guild_id=? AND user_id=? AND kind=?').get(g,u,kind);
      if(row && now<Number(row.last_at)+cooldown) return {ok:false,amount,next:Number(row.last_at)+cooldown};
      if(this.profile(g,u).balance>MAX_BALANCE-amount) throw new RuleError('Limite de saldo atingido.');
      this.db.prepare('UPDATE accounts SET balance=balance+? WHERE guild_id=? AND user_id=?').run(amount,g,u);
      this.db.prepare('INSERT INTO rewards VALUES (?,?,?,?) ON CONFLICT(guild_id,user_id,kind) DO UPDATE SET last_at=excluded.last_at').run(g,u,kind,now);
      return {ok:true,amount,next:now+cooldown};
    });
  }
  transfer(g: string, from: string, to: string, amount: number, operation: string) {
    if (from === to) throw new RuleError('Você não pode transferir para si mesmo.');
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > MAX_BALANCE) throw new RuleError('Valor inválido.');
    this.transaction(() => {
      this.once(operation); this.ensure(g,from); this.ensure(g,to);
      if (this.profile(g,from).balance < amount) throw new RuleError('Saldo insuficiente.');
      if (this.profile(g,to).balance > MAX_BALANCE - amount) throw new RuleError('O destinatário atingiu o limite de saldo.');
      this.db.prepare('UPDATE accounts SET balance=balance-? WHERE guild_id=? AND user_id=?').run(amount,g,from);
      this.db.prepare('UPDATE accounts SET balance=balance+? WHERE guild_id=? AND user_id=?').run(amount,g,to);
    });
  }
  inventory(g:string,u:string): string[] {
    return this.db.prepare('SELECT item_id FROM inventory WHERE guild_id=? AND user_id=? ORDER BY item_id').all(g,u).map(r => String(r.item_id));
  }
  buy(g:string,u:string,id:string,operation:string) {
    const item = SHOP.find(x => x.id === id); if (!item) throw new RuleError('Item inexistente.');
    this.transaction(() => {
      this.once(operation); this.ensure(g,u);
      if (this.inventory(g,u).includes(id)) throw new RuleError('Você já possui esse item.');
      if (this.profile(g,u).balance < item.price) throw new RuleError('Saldo insuficiente.');
      this.db.prepare('UPDATE accounts SET balance=balance-?,badge=? WHERE guild_id=? AND user_id=?').run(item.price,id,g,u);
      this.db.prepare('INSERT INTO inventory VALUES (?,?,?)').run(g,u,id);
    });
    return item;
  }
  equip(g:string,u:string,id:string) {
    this.transaction(() => {
      if (!this.inventory(g,u).includes(id)) throw new RuleError('Você ainda não possui esse item.');
      this.db.prepare('UPDATE accounts SET badge=? WHERE guild_id=? AND user_id=?').run(id,g,u);
    });
  }
  private ensureProgress(g:string,u:string){this.db.prepare('INSERT OR IGNORE INTO progression(guild_id,user_id) VALUES (?,?)').run(g,u);}
  progress(g:string,u:string){
    const row=this.db.prepare('SELECT bank,xp,bio,day,activity,mission_claimed,last_activity FROM progression WHERE guild_id=? AND user_id=?').get(g,u);
    return row?{bank:Number(row.bank),xp:Number(row.xp),bio:String(row.bio),day:Number(row.day),activity:Number(row.activity),claimed:Boolean(row.mission_claimed),last:Number(row.last_activity)}:{bank:0,xp:0,bio:'',day:-1,activity:0,claimed:false,last:0};
  }
  bankMove(g:string,u:string,amount:number,deposit:boolean,operation:string){
    if(!Number.isSafeInteger(amount)||amount<1||amount>MAX_BALANCE)throw new RuleError('Valor inválido.');
    return this.transaction(()=>{
      this.once(operation);this.ensure(g,u);this.ensureProgress(g,u);
      const wallet=this.profile(g,u).balance,bank=this.progress(g,u).bank;
      if(deposit?(wallet<amount||bank>MAX_BALANCE-amount):(bank<amount||wallet>MAX_BALANCE-amount))throw new RuleError('Saldo insuficiente ou limite atingido.');
      const delta=deposit?amount:-amount;
      this.db.prepare('UPDATE accounts SET balance=balance-? WHERE guild_id=? AND user_id=?').run(delta,g,u);
      this.db.prepare('UPDATE progression SET bank=bank+? WHERE guild_id=? AND user_id=?').run(delta,g,u);
      return this.progress(g,u);
    });
  }
  setBio(g:string,u:string,bio:string){
    bio=bio.trim();if(bio.length>160)throw new RuleError('Sua bio pode ter até 160 caracteres.');
    this.ensureProgress(g,u);this.db.prepare('UPDATE progression SET bio=? WHERE guild_id=? AND user_id=?').run(bio,g,u);
  }
  activity(g:string,u:string,now=Date.now()){
    const day=Math.floor((now-10800000)/DAY);
    return this.transaction(()=>{
      this.ensureProgress(g,u);const p=this.progress(g,u);
      if(p.last&&now-p.last<60000)return false;
      const count=p.day===day?p.activity:0;
      if(count>=20)return false;
      this.db.prepare('UPDATE progression SET xp=xp+10,last_activity=?,day=?,activity=?,mission_claimed=? WHERE guild_id=? AND user_id=?').run(now,day,count+1,p.day===day&&p.claimed?1:0,g,u);
      return true;
    });
  }
  mission(g:string,u:string,now=Date.now()){
    const day=Math.floor((now-10800000)/DAY);const p=this.progress(g,u);
    return {count:p.day===day?p.activity:0,claimed:p.day===day&&p.claimed};
  }
  claimMission(g:string,u:string,now=Date.now()){
    return this.transaction(()=>{
      const p=this.mission(g,u,now);
      if(p.count<5||p.claimed)throw new RuleError(p.claimed?'Missão já resgatada hoje.':'Realize 5 atividades válidas primeiro.');
      this.ensure(g,u);
      if(this.profile(g,u).balance>MAX_BALANCE-75)throw new RuleError('Limite de saldo atingido.');
      this.db.prepare('UPDATE accounts SET balance=balance+75 WHERE guild_id=? AND user_id=?').run(g,u);
      this.db.prepare('UPDATE progression SET mission_claimed=1 WHERE guild_id=? AND user_id=?').run(g,u);
    });
  }
  audit(id:string,g:string,u:string,action:string){
    this.db.prepare('INSERT OR IGNORE INTO notice_audit VALUES (?,?,?,?,?)').run(id,g,u,action,Date.now());
  }
  history(g:string){return this.db.prepare('SELECT user_id,action,created FROM notice_audit WHERE guild_id=? ORDER BY created DESC LIMIT 10').all(g);}
  stats(g:string){return {accounts:Number(this.db.prepare('SELECT COUNT(*) AS n FROM accounts WHERE guild_id=?').get(g)?.n??0),profiles:Number(this.db.prepare('SELECT COUNT(*) AS n FROM progression WHERE guild_id=?').get(g)?.n??0)};}
  alertChannel(g:string,c?:string){if(c)this.db.prepare('INSERT INTO alert_channels VALUES (?,?) ON CONFLICT(guild_id) DO UPDATE SET channel_id=excluded.channel_id').run(g,c);return this.db.prepare('SELECT channel_id FROM alert_channels WHERE guild_id=?').get(g)?.channel_id as string|undefined;}
  alertTargets(){return this.db.prepare('SELECT guild_id,channel_id FROM alert_channels').all().map(r=>({guild:String(r.guild_id),channel:String(r.channel_id)}));}
  alertInitialized(g:string){return Boolean(this.db.prepare('SELECT 1 FROM alert_initialized WHERE guild_id=?').get(g));}
  alertSeen(g:string,url:string){return Boolean(this.db.prepare('SELECT 1 FROM alert_seen WHERE guild_id=? AND url=?').get(g,url));}
  markAlert(g:string,url:string){this.db.prepare('INSERT OR IGNORE INTO alert_seen VALUES (?,?)').run(g,url);}
  initAlerts(g:string,urls:string[]){this.transaction(()=>{for(const u of urls)this.markAlert(g,u);this.db.prepare('INSERT OR IGNORE INTO alert_initialized VALUES (?)').run(g);});}
  disableAlerts(g:string){this.db.prepare('DELETE FROM alert_channels WHERE guild_id=?').run(g);}
  position(g:string,u:string):number|null {
    const {balance}=this.profile(g,u);
    if(balance<=0)return null;
    const count=this.db.prepare('SELECT COUNT(*) AS n FROM accounts WHERE guild_id=? AND (balance>? OR (balance=? AND user_id<?))').get(g,balance,balance,u);
    return Number(count?.n??0)+1;
  }
  ranking(g:string): Rank[] {
    return this.db.prepare('SELECT user_id,balance FROM accounts WHERE guild_id=? AND balance>0 ORDER BY balance DESC,user_id LIMIT 10').all(g) as Rank[];
  }
}
