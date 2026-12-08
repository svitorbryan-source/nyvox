import { randomInt } from 'node:crypto';
import { JOBS,RP_ITEMS,RP_ACTIVITIES } from './v1-catalog.ts';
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
      CREATE TABLE IF NOT EXISTS rp_city(guild_id TEXT NOT NULL,user_id TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 0,job TEXT NOT NULL DEFAULT 'entregador',jail INTEGER NOT NULL DEFAULT 0,offenses INTEGER NOT NULL DEFAULT 0,successes INTEGER NOT NULL DEFAULT 0,failures INTEGER NOT NULL DEFAULT 0,weapon TEXT NOT NULL DEFAULT '',armor TEXT NOT NULL DEFAULT '',ammo INTEGER NOT NULL DEFAULT 0,escaped_at INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(guild_id,user_id));
      CREATE TABLE IF NOT EXISTS rp_inventory(guild_id TEXT NOT NULL,user_id TEXT NOT NULL,item TEXT NOT NULL,PRIMARY KEY(guild_id,user_id,item));
      CREATE TABLE IF NOT EXISTS rp_history(guild_id TEXT NOT NULL,user_id TEXT NOT NULL,action TEXT NOT NULL,created INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS rp_history_idx ON rp_history(guild_id,user_id,created DESC);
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
    // One atomic write; rejected cooldowns/caps do not start an explicit write transaction.
    return this.db.prepare(`INSERT INTO progression(guild_id,user_id,xp,last_activity,day,activity)
      VALUES(?,?,10,?,?,1)
      ON CONFLICT(guild_id,user_id) DO UPDATE SET
        xp=progression.xp+10,last_activity=excluded.last_activity,day=excluded.day,
        activity=CASE WHEN progression.day=excluded.day THEN progression.activity+1 ELSE 1 END,
        mission_claimed=CASE WHEN progression.day=excluded.day AND progression.mission_claimed<>0 THEN 1 ELSE 0 END
      WHERE (progression.last_activity=0 OR excluded.last_activity-progression.last_activity>=60000)
        AND (progression.day<>excluded.day OR progression.activity<20)`).run(g,u,now,day).changes>0;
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
  communityReward(g:string,u:string,event:string,amount:number){
    if(!/^[a-f0-9]{16}$/.test(event)||!Number.isSafeInteger(amount)||amount<1||amount>100)throw new RuleError('Recompensa inválida.');
    return this.transaction(()=>{
      const op='community:'+g+':'+event+':'+u;
      if(this.db.prepare('SELECT 1 FROM operations WHERE id=?').get(op))return false;
      this.ensure(g,u);
      if(this.profile(g,u).balance>MAX_BALANCE-amount)throw new RuleError('Limite de saldo atingido.');
      this.once(op);this.db.prepare('UPDATE accounts SET balance=balance+? WHERE guild_id=? AND user_id=?').run(amount,g,u);
      return true;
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

  city(g:string,u:string){
    const r=this.db.prepare('SELECT * FROM rp_city WHERE guild_id=? AND user_id=?').get(g,u);
    return {active:Boolean(r?.active),job:String(r?.job??'entregador'),jail:Number(r?.jail??0),offenses:Number(r?.offenses??0),successes:Number(r?.successes??0),failures:Number(r?.failures??0),weapon:String(r?.weapon??''),armor:String(r?.armor??''),ammo:Number(r?.ammo??0),escapedAt:Number(r?.escaped_at??0)};
  }
  private rpEnsure(g:string,u:string){this.db.prepare('INSERT OR IGNORE INTO rp_city(guild_id,user_id) VALUES (?,?)').run(g,u);this.ensure(g,u);}
  private rpLog(g:string,u:string,action:string,now:number){this.db.prepare('INSERT INTO rp_history VALUES (?,?,?,?)').run(g,u,action,now);this.db.prepare('DELETE FROM rp_history WHERE guild_id=? AND user_id=? AND rowid NOT IN (SELECT rowid FROM rp_history WHERE guild_id=? AND user_id=? ORDER BY rowid DESC LIMIT 30)').run(g,u,g,u);}
  private rpCheck(g:string,u:string,now:number,free=true){const c=this.city(g,u);if(!c.active)throw new RuleError('Ative seu personagem com /entrarcidade.');if(free&&c.jail>now)throw new RuleError('Seu personagem está preso. Use /prisao ou /fianca.');return c;}
  cityJoin(g:string,u:string,active:boolean,now=Date.now()){
    return this.transaction(()=>{this.rpEnsure(g,u);if(!active&&this.city(g,u).jail>now)throw new RuleError('Seu personagem precisa terminar a prisão antes de sair.');this.db.prepare('UPDATE rp_city SET active=? WHERE guild_id=? AND user_id=?').run(Number(active),g,u);return this.city(g,u);});
  }
  cityJob(g:string,u:string,job:string,now=Date.now()){
    if(!Object.hasOwn(JOBS,job))throw new RuleError('Profissão inválida.');
    return this.transaction(()=>{this.rpCheck(g,u,now);this.db.prepare('UPDATE rp_city SET job=? WHERE guild_id=? AND user_id=?').run(job,g,u);return this.city(g,u);});
  }
  rpItems(g:string,u:string){return this.db.prepare('SELECT item FROM rp_inventory WHERE guild_id=? AND user_id=? ORDER BY item').all(g,u).map(r=>String(r.item));}
  rpTrade(g:string,u:string,item:string,buy:boolean,op:string,now=Date.now()){
    if(!Object.hasOwn(RP_ITEMS,item))throw new RuleError('Item inválido.');
    const p=RP_ITEMS[item as keyof typeof RP_ITEMS],price=buy?p.price:Math.floor(p.price/2);
    return this.transaction(()=>{this.rpCheck(g,u,now);this.once(op);const has=this.rpItems(g,u).includes(item),balance=this.profile(g,u).balance;
      if(buy?(has||balance<price):(!has||balance>MAX_BALANCE-price))throw new RuleError(buy?'Item já adquirido ou saldo insuficiente.':'Item não adquirido ou limite de saldo.');
      if(buy){this.db.prepare('INSERT INTO rp_inventory VALUES (?,?,?)').run(g,u,item);}
      else{this.db.prepare('DELETE FROM rp_inventory WHERE guild_id=? AND user_id=? AND item=?').run(g,u,item);this.db.prepare("UPDATE rp_city SET ammo=CASE WHEN weapon=? THEN 0 ELSE ammo END,weapon=CASE WHEN weapon=? THEN '' ELSE weapon END,armor=CASE WHEN armor=? THEN '' ELSE armor END WHERE guild_id=? AND user_id=?").run(item,item,item,g,u);}
      this.db.prepare('UPDATE accounts SET balance=balance+? WHERE guild_id=? AND user_id=?').run(buy?-price:price,g,u);
      return {price,name:p.name};
    });
  }
  rpEquip(g:string,u:string,item:string,kind:'weapon'|'armor',now=Date.now()){
    return this.transaction(()=>{const c=this.rpCheck(g,u,now);
      if(item&&(!Object.hasOwn(RP_ITEMS,item)||RP_ITEMS[item as keyof typeof RP_ITEMS].kind!==kind||!this.rpItems(g,u).includes(item)))throw new RuleError('Adquira um equipamento compatível em /arsenal.');
      if(kind==='weapon')this.db.prepare('UPDATE rp_city SET weapon=?,ammo=? WHERE guild_id=? AND user_id=?').run(item,item===c.weapon?c.ammo:0,g,u);
      else this.db.prepare('UPDATE rp_city SET armor=? WHERE guild_id=? AND user_id=?').run(item,g,u);
      return this.city(g,u);
    });
  }
  rpReload(g:string,u:string,op:string,now=Date.now()){
    return this.transaction(()=>{const c=this.rpCheck(g,u,now);this.once(op);if(!c.weapon)throw new RuleError('Equipe um item primeiro.');if(c.ammo>=5)throw new RuleError('Recursos completos.');const price=(5-c.ammo)*8;if(this.profile(g,u).balance<price)throw new RuleError('Saldo insuficiente.');
      this.db.prepare('UPDATE accounts SET balance=balance-? WHERE guild_id=? AND user_id=?').run(price,g,u);this.db.prepare('UPDATE rp_city SET ammo=5 WHERE guild_id=? AND user_id=?').run(g,u);return price;});
  }
  rpAction(g:string,u:string,kind:keyof typeof RP_ACTIVITIES,op:string,now=Date.now()){
    if(!Object.hasOwn(RP_ACTIVITIES,kind))throw new RuleError('Atividade inválida.');
    const spec=RP_ACTIVITIES[kind];
    return this.transaction(()=>{const c=this.rpCheck(g,u,now);this.once(op);
      const row=this.db.prepare('SELECT last_at FROM rewards WHERE guild_id=? AND user_id=? AND kind=?').get(g,u,'rp:'+kind);
      const next=Number(row?.last_at??0)+spec.minutes*60000;
      if(row&&now<next)throw new RuleError('Disponível novamente <t:'+Math.ceil(next/1000)+':R>.');
      if(kind==='patrulha'&&c.job!=='guarda')throw new RuleError('Escolha a profissão Guarda primeiro.');
      if(kind==='reabilitar'&&c.offenses===0)throw new RuleError('Seu personagem não tem ocorrências para reduzir.');
      const risk=kind==='crime'||kind==='assaltar';
      if(kind==='assaltar'&&(!c.weapon||c.ammo<1))throw new RuleError('Equipe um item virtual e reponha seus recursos com /recarregar.');
      const ok=!risk||randomInt(100)<(kind==='crime'?65:55)+(c.armor?5:0);
      let coins=ok?(kind==='expediente'?JOBS[c.job as keyof typeof JOBS].pay:spec.coins):0;
      if(this.profile(g,u).balance>MAX_BALANCE-coins)throw new RuleError('Limite de saldo atingido.');
      if(coins)this.db.prepare('UPDATE accounts SET balance=balance+? WHERE guild_id=? AND user_id=?').run(coins,g,u);
      if(kind==='assaltar')this.db.prepare('UPDATE rp_city SET ammo=ammo-1 WHERE guild_id=? AND user_id=?').run(g,u);
      if(risk)this.db.prepare('UPDATE rp_city SET offenses=offenses+1,successes=successes+?,failures=failures+?,jail=? WHERE guild_id=? AND user_id=?').run(Number(ok),Number(!ok),ok?0:now+15*60000,g,u);
      if(kind==='reabilitar')this.db.prepare('UPDATE rp_city SET offenses=offenses-1 WHERE guild_id=? AND user_id=?').run(g,u);
      this.db.prepare('INSERT INTO rewards VALUES (?,?,?,?) ON CONFLICT(guild_id,user_id,kind) DO UPDATE SET last_at=excluded.last_at').run(g,u,'rp:'+kind,now);
      this.rpLog(g,u,kind+(risk?(ok?' · missão concluída':' · prisão virtual'):''),now);
      return {ok,coins,next:now+spec.minutes*60000,jail:this.city(g,u).jail};
    });
  }
  rpBail(g:string,u:string,op:string,now=Date.now()){
    return this.transaction(()=>{const c=this.rpCheck(g,u,now,false);this.once(op);if(c.jail<=now)throw new RuleError('Seu personagem não está preso.');const price=60;if(this.profile(g,u).balance<price)throw new RuleError('Saldo insuficiente para a fiança de 60 moedas.');this.db.prepare('UPDATE accounts SET balance=balance-? WHERE guild_id=? AND user_id=?').run(price,g,u);this.db.prepare('UPDATE rp_city SET jail=0 WHERE guild_id=? AND user_id=?').run(g,u);this.rpLog(g,u,'fiança paga',now);return price;});
  }
  rpEscape(g:string,u:string,op:string,answer:string,now=Date.now()){
    return this.transaction(()=>{const c=this.rpCheck(g,u,now,false);this.once(op);if(c.jail<=now)throw new RuleError('Seu personagem não está preso.');if(c.escapedAt&&now-c.escapedAt<300000)throw new RuleError('Uma tentativa a cada 5 minutos.');
      const ok=answer.trim()==='12';
      this.db.prepare('UPDATE rp_city SET escaped_at=?,jail=? WHERE guild_id=? AND user_id=?').run(now,ok?0:c.jail,g,u);this.rpLog(g,u,ok?'desafio de fuga concluído':'tentativa de fuga',now);return ok;});
  }
  rpRecords(g:string,u:string){return this.db.prepare('SELECT action,created FROM rp_history WHERE guild_id=? AND user_id=? ORDER BY rowid DESC LIMIT 8').all(g,u);}
  rpWanted(g:string){return this.db.prepare('SELECT user_id,offenses FROM rp_city WHERE guild_id=? AND active=1 AND offenses>0 ORDER BY offenses DESC,user_id LIMIT 10').all(g);}
  rankXp(g:string){return this.db.prepare('SELECT user_id,xp FROM progression WHERE guild_id=? AND xp>0 ORDER BY xp DESC,user_id LIMIT 10').all(g);}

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
