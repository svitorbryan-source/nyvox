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
