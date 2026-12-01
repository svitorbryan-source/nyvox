import {DatabaseSync} from 'node:sqlite';
import {randomBytes,createHash} from 'node:crypto';
import {RuleError} from './economy.ts';
export const BIOX_URL='https://biox-bio.vercel.app';
const API='https://lmhvuqcnrjfmrqztedha.supabase.co/rest/v1/profiles';
// This is the project's PUBLIC anon key; RLS still applies. Never use a service-role key here.
const PUBLIC_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxtaHZ1cWNucmpmbXJxenRlZGhhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4OTA3ODgsImV4cCI6MjExMTQ2Njc4OH0.4Wur0Gs1yNRcm2bfkeNcKJ1DXDx8naOUfYv6Wgj0t6I";
export const USERNAME=/^[a-z0-9][a-z0-9._-]{2,23}$/;
const ID=/^\d{17,20}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const CODE=/\bNYVOX-[a-f0-9]{32}\b/g;
const hash=(v:string)=>createHash('sha256').update(v).digest('hex');
export type PublicProfile={user_id:string;username:string;bio:string;published:true};
type Pending={discord_id:string;profile_id:string;username:string;digest:string;expires:number;issued:number};
export type Lookup=(filter:{username:string}|{user_id:string})=>Promise<PublicProfile|null>;
let active=0;
export async function publicProfile(filter:{username:string}|{user_id:string}):Promise<PublicProfile|null>{
 const field='username' in filter?'username':'user_id',value='username' in filter?filter.username:filter.user_id;
 if(!(field==='username'?USERNAME:UUID).test(value))throw new RuleError('Perfil BioX inválido.');
 if(active>=5)throw new RuleError('BioX ocupada. Tente novamente em instantes.');
 active++;
 try{
  const url=new URL(API);url.searchParams.set('select','user_id,username,bio,published');url.searchParams.set(field,'eq.'+value);url.searchParams.set('published','eq.true');url.searchParams.set('limit','1');
  const r=await fetch(url,{headers:{apikey:PUBLIC_KEY,Authorization:'Bearer '+PUBLIC_KEY,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(7000)});
  if(!r.ok||!r.body)throw Error('upstream');
  const reader=r.body.getReader();let size=0;const chunks:Uint8Array[]=[];
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>16000)throw Error('size');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
  const result=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!Array.isArray(result))throw Error('schema');
  if(!result.length)return null;
  const p=result[0];
  if(!p||p.published!==true||typeof p.username!=='string'||!USERNAME.test(p.username)||typeof p.user_id!=='string'||!UUID.test(p.user_id)||typeof p.bio!=='string'||p[field]!==value)throw Error('schema');
  return {user_id:p.user_id,username:p.username,bio:p.bio,published:true};
 }catch{throw new RuleError('Não foi possível consultar a BioX agora. Tente novamente.');}finally{active--;}
}
export class BioxLinks{
 private db:DatabaseSync;
 private lookup:Lookup;
 constructor(path:string,lookup:Lookup=publicProfile){
  this.lookup=lookup;
  this.db=new DatabaseSync(path);this.db.exec(`PRAGMA busy_timeout=5000;
   CREATE TABLE IF NOT EXISTS biox_links(discord_id TEXT PRIMARY KEY,profile_id TEXT NOT NULL UNIQUE,linked_at INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS biox_pending(discord_id TEXT PRIMARY KEY,profile_id TEXT NOT NULL,username TEXT NOT NULL,digest TEXT NOT NULL,expires INTEGER NOT NULL,issued INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS biox_throttle(discord_id TEXT PRIMARY KEY,until INTEGER NOT NULL);`);
 }
 close(){this.db.close();}
 private tx<T>(f:()=>T):T{this.db.exec('BEGIN IMMEDIATE');try{const r=f();this.db.exec('COMMIT');return r;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 private check(id:string){if(!ID.test(id))throw new RuleError('Conta Discord inválida.');}
 private rate(id:string,now:number){this.tx(()=>{this.db.prepare('DELETE FROM biox_throttle WHERE until<=?').run(now);if(this.db.prepare('SELECT 1 FROM biox_throttle WHERE discord_id=?').get(id))throw new RuleError('Aguarde 10 segundos antes de tentar novamente.');this.db.prepare('INSERT INTO biox_throttle VALUES (?,?)').run(id,now+10000);});}
 private pending(id:string){return this.db.prepare('SELECT * FROM biox_pending WHERE discord_id=?').get(id) as Pending|undefined;}
 private linked(id:string){return this.db.prepare('SELECT profile_id FROM biox_links WHERE discord_id=?').get(id)?.profile_id as string|undefined;}
 async begin(id:string,username:string,now=Date.now()){
  this.check(id);if(!USERNAME.test(username))throw new RuleError('Informe o username da BioX, sem link ou @.');
  this.rate(id,now);
  if(this.linked(id))throw new RuleError('Já existe um perfil vinculado. Use .desvincular antes de trocar.');
  const p=await this.lookup({username});
  if(!p)throw new RuleError('Perfil não encontrado ou não publicado na BioX.');
  if(this.db.prepare('SELECT 1 FROM biox_links WHERE profile_id=?').get(p.user_id))throw new RuleError('Este perfil já está vinculado a uma conta Discord.');
  const code='NYVOX-'+randomBytes(16).toString('hex');
  this.tx(()=>{this.db.prepare('DELETE FROM biox_pending WHERE expires<=?').run(now);if(this.linked(id))throw new RuleError('Já existe um perfil vinculado.');this.db.prepare('INSERT INTO biox_pending VALUES (?,?,?,?,?,?) ON CONFLICT(discord_id) DO UPDATE SET profile_id=excluded.profile_id,username=excluded.username,digest=excluded.digest,expires=excluded.expires,issued=excluded.issued').run(id,p.user_id,p.username,hash(code),now+600000,now);});
  return {code,username:p.username};
 }
 copyCode(id:string,code:string,now=Date.now()){
  this.check(id);const p=this.pending(id);
  if(!p||p.expires<=now||!/^NYVOX-[a-f0-9]{32}$/.test(code)||hash(code)!==p.digest)throw new RuleError('Código expirado, utilizado ou substituído. Gere outro em .vincular.');
  return code;
 }
 async confirm(id:string,now=Date.now()){
  this.check(id);this.rate(id,now);
  const p=this.pending(id);
  if(!p||p.expires<=now)throw new RuleError('Código expirado ou não solicitado. Use .vincular SEU_USERNAME.');
  const started=Date.now();
  const profile=await this.lookup({user_id:p.profile_id});
  const confirmedAt=now+Math.max(0,Date.now()-started);
  if(!profile||!(profile.bio.match(CODE)??[]).some(code=>hash(code)===p.digest))throw new RuleError('Código não encontrado na bio pública. Salve a alteração e tente novamente.');
  this.tx(()=>{
   const current=this.pending(id);
   if(!current||current.digest!==p.digest||current.expires<=confirmedAt)throw new RuleError('Solicitação expirou ou foi substituída.');
   if(this.linked(id)||this.db.prepare('SELECT 1 FROM biox_links WHERE profile_id=?').get(p.profile_id))throw new RuleError('Esta conta ou perfil já está vinculado.');
   this.db.prepare('INSERT INTO biox_links VALUES (?,?,?)').run(id,p.profile_id,now);
   this.db.prepare('DELETE FROM biox_pending WHERE discord_id=?').run(id);
  });
  return {username:profile.username};
 }
 async profile(id:string){this.check(id);const p=this.linked(id);return p?this.lookup({user_id:p}):null;}
 unlink(id:string){this.check(id);return this.tx(()=>{const a=this.db.prepare('DELETE FROM biox_links WHERE discord_id=?').run(id);const b=this.db.prepare('DELETE FROM biox_pending WHERE discord_id=?').run(id);return Boolean(a.changes||b.changes);});}
}
