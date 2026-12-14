import {DatabaseSync} from 'node:sqlite';
import {ChannelType,ContainerBuilder,MediaGalleryBuilder,MediaGalleryItemBuilder,Events,MessageFlags,MessageType,PermissionFlagsBits as P} from 'discord.js';
import type {Client,Guild,GuildMember,Message,TextChannel} from 'discord.js';
import {panelText,panelSeparator,panelArtwork} from './panel-style.ts';
import {RuleError} from './economy.ts';
import {authorizePanelPublication} from './owners.ts';
import {removeInvocation} from './command-cleanup.ts';
import {privateStaffChannel} from './staff-panel.ts';
import type {TicketStore} from './ticket-store.ts';
const noMentions={parse:[] as []},snow=/^\d{17,20}$/,day=86400000;
type Config={guild:string;channel:string;message:string;roles:string};
export type StaffRankRow={member:string;messages:number;tickets:number;punishments:number;points:number};
export function staffPoints(messages:number,tickets:number,punishments:number){return messages+5*tickets+5*punishments;}
export class StaffRankStore{
 private db:DatabaseSync;
 constructor(path:string){
  this.db=new DatabaseSync(path);
  this.db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS nyvox_staff_rank_config(guild TEXT PRIMARY KEY,channel TEXT NOT NULL,message TEXT NOT NULL,roles TEXT NOT NULL); CREATE TABLE IF NOT EXISTS nyvox_staff_rank_messages(guild TEXT NOT NULL,member TEXT NOT NULL,total INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(guild,member)); CREATE TABLE IF NOT EXISTS nyvox_staff_rank_seen(guild TEXT NOT NULL,message TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(guild,message)); CREATE INDEX IF NOT EXISTS nyvox_staff_rank_seen_age ON nyvox_staff_rank_seen(created);");
 }
 close(){this.db.close();}
 get(g:string){return this.db.prepare('SELECT * FROM nyvox_staff_rank_config WHERE guild=?').get(g) as Config|undefined;}
 roles(g:string):string[]{const cfg=this.get(g);if(!cfg)return [];const r:unknown=JSON.parse(cfg.roles);return Array.isArray(r)?r.filter((x):x is string=>typeof x==='string'&&snow.test(x)):[];}
 configure(g:string,c:string,m:string,roles:string[]){
  if(!roles.length||roles.length>10||roles.some(r=>!snow.test(r)||r===g))throw new RuleError('Informe de 1 a 10 cargos da staff.');
  this.db.prepare('INSERT INTO nyvox_staff_rank_config VALUES(?,?,?,?) ON CONFLICT(guild) DO UPDATE SET channel=excluded.channel,message=excluded.message,roles=excluded.roles').run(g,c,m,JSON.stringify([...new Set(roles)]));
 }
 disable(g:string){this.db.prepare('DELETE FROM nyvox_staff_rank_config WHERE guild=?').run(g);}
 countMessage(g:string,u:string,id:string,created:number,now=Date.now()){
  if(!this.get(g)||!snow.test(u)||!snow.test(id)||!Number.isSafeInteger(created)||created<now-day||created>now+60000)return false;
  this.db.exec('BEGIN IMMEDIATE');
  try{
   const added=this.db.prepare('INSERT OR IGNORE INTO nyvox_staff_rank_seen VALUES(?,?,?)').run(g,id,created).changes===1;
   if(added)this.db.prepare('INSERT INTO nyvox_staff_rank_messages VALUES(?,?,1) ON CONFLICT(guild,member) DO UPDATE SET total=total+1').run(g,u);
   this.db.exec('COMMIT');return added;
  }catch(e){this.db.exec('ROLLBACK');throw e;}
 }
 prune(now=Date.now()){this.db.prepare('DELETE FROM nyvox_staff_rank_seen WHERE created<?').run(now-day);}
 rows(g:string):StaffRankRow[]{
  // Existing authoritative records are reused; a ticket counts once, and failed/fake/reversed sanctions are excluded.
  const rows=this.db.prepare("WITH metrics AS (SELECT member,total AS messages,0 AS tickets,0 AS punishments FROM nyvox_staff_rank_messages WHERE guild=? UNION ALL SELECT COALESCE(claimed,closed_by) AS member,0,COUNT(*),0 FROM nyvox_tickets WHERE guild=? AND status='closed' AND channel IS NOT NULL AND COALESCE(claimed,closed_by) IS NOT NULL AND COALESCE(claimed,closed_by)<>owner GROUP BY COALESCE(claimed,closed_by) UNION ALL SELECT actor AS member,0,0,COUNT(*) FROM nyvox_mod_cases WHERE guild=? AND status='success' AND action IN ('ban','kick','warn','mute') GROUP BY actor) SELECT member,SUM(messages) AS messages,SUM(tickets) AS tickets,SUM(punishments) AS punishments FROM metrics GROUP BY member ORDER BY SUM(messages)+5*SUM(tickets)+5*SUM(punishments) DESC,member ASC").all(g,g,g) as unknown as Omit<StaffRankRow,'points'>[];
  return rows.filter(r=>snow.test(r.member)).map(r=>({...r,points:staffPoints(r.messages,r.tickets,r.punishments)}));
 }
}
export function staffRankView(rows:StaffRankRow[]){
 const c=new ContainerBuilder();
 const artwork=panelArtwork('geral');
 if(artwork)c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://'+artwork.name).setDescription('Ranking da Staff')));
 c.addTextDisplayComponents(panelText('## 🏆 Ranking da Staff — Geral\nAtualizado automaticamente a cada 10 minutos.')).addSeparatorComponents(panelSeparator());
 const medals=['🥇','🥈','🥉'];
 if(!rows.length)c.addTextDisplayComponents(panelText('Ainda não há atividades registradas para a equipe.'));
 else c.addTextDisplayComponents(panelText(rows.slice(0,10).map((r,i)=>(medals[i]??'#'+(i+1))+' | <@'+r.member+'>\n**'+r.points+' Pontos**\n'+'\x60'+r.messages+' msgs | '+r.tickets+' tickets | '+r.punishments+' punições\x60').join('\n\n')));
 return {components:[c],files:artwork?[artwork]:[],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
// Discord may supply numeric component IDs; those are not part of the visual payload.
export function sameRankComponents(a:unknown,b:unknown){
 function canonical(v:unknown):unknown{
  if(Array.isArray(v))return v.map(canonical);
  if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).filter(([k,x])=>k!=='id'&&x!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,canonical(x)]));
  return v;
 }
 return JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
}
export function staffRankRoleIds(input:string){
 const args=input.trim().split(/\s+/).filter(Boolean);
 const ids=args.map(x=>/^<@&(\d{17,20})>$/.exec(x)?.[1]??(snow.test(x)?x:''));
 if(!ids.length||ids.length>10||ids.some(x=>!x))throw new RuleError('Use .rank staff @cargo (ou IDs de até 10 cargos).');
 return [...new Set(ids)];
}
export function staffRankEligible(m:GuildMember,roles:readonly string[]){return !m.user.bot&&roles.some(r=>m.roles.cache.has(r));}
export function staffRankMessageEligible(m:Message<true>,roles:readonly string[],blocked:(g:string,c:string)=>boolean){
 return !m.author.bot&&!m.webhookId&&!m.system&&[MessageType.Default,MessageType.Reply].includes(m.type)&&!m.content.startsWith('.')&&Boolean(m.content.trim()||m.attachments.size)&&m.channel.type===ChannelType.GuildText&&!blocked(m.guildId,m.channelId)&&Boolean(m.channel.permissionsFor(m.guild.roles.everyone)?.has(P.ViewChannel))&&Boolean(m.member&&staffRankEligible(m.member,roles));
}
export class StaffRank{
 private store:StaffRankStore;
 private tickets:Pick<TicketStore,'config'>;
 private blocked:(g:string,c:string)=>boolean;
 private busy=new Set<string>();
 private ticking=false;
 private timer?:ReturnType<typeof setInterval>;
 constructor(store:StaffRankStore,tickets:Pick<TicketStore,'config'>,blocked:(g:string,c:string)=>boolean){this.store=store;this.tickets=tickets;this.blocked=blocked;}
 observe(m:Message<true>){
  if(m.content.startsWith('.'))return;
  const roles=this.store.roles(m.guildId);
  if(roles.length&&staffRankMessageEligible(m,roles,this.blocked))this.store.countMessage(m.guildId,m.author.id,m.id,m.createdTimestamp);
 }
 private async resolveRoles(g:Guild,arg:string){
  const available=await g.roles.fetch();
  let ids=arg?staffRankRoleIds(arg):this.store.roles(g.id);
  if(!ids.length){
   const ticketRole=this.tickets.config(g.id)?.role;
   ids=[...(ticketRole&&available.has(ticketRole)?[ticketRole]:[]),...available.filter(r=>['staff','equipe','helper'].includes(r.name.trim().toLowerCase())&&r.id!==g.id).map(r=>r.id)];
   ids=[...new Set(ids)];
  }
  if(!ids.length||ids.length>10||ids.some(id=>id===g.id||!available.has(id)))throw new RuleError('Informe os cargos da equipe: .rank staff @cargo (até 10 cargos).');
  return ids;
 }
 private async ranked(g:Guild,roles:string[]){
  const list:StaffRankRow[]=[];
  for(const r of this.store.rows(g.id)){
   let m:GuildMember;
   try{m=await g.members.fetch({user:r.member,force:true});}catch(e){if(e&&typeof e==='object'&&'code' in e&&Number(e.code)===10007)continue;throw e;}
   if(staffRankEligible(m,roles))list.push(r);
   if(list.length===10)break;
  }
  return list;
 }
 private async channel(g:Guild,id:string,me:GuildMember){
  const c=await g.channels.fetch(id,{force:true}).catch(()=>null);
  if(c?.type!==ChannelType.GuildText||this.blocked(g.id,id)||!privateStaffChannel(c,me))throw new RuleError('Use um canal privado da staff, com Ver canal negado para @everyone e acesso ao Nyvox.');
  return c;
 }
 private async removeOld(g:Guild,cfg:Config,me:GuildMember){
  const c=await g.channels.fetch(cfg.channel).catch(()=>null);
  if(c?.type===ChannelType.GuildText){const m=await c.messages.fetch(cfg.message).catch(()=>null);if(m?.author.id===me.id)if(m)await m.delete().catch(()=>{});}
 }
 async command(m:Message<true>){
  const match=/^\.\s*rank\s+staff(?:\s+([\s\S]*))?$/i.exec(m.content.trim());if(!match)return false;
  if(!m.channel.isSendable())return true;
  const g=m.guild,arg=(match[1]??'').trim();
  try{
   const actor=await g.members.fetch({user:m.author.id,force:true});authorizePanelPublication(actor.id,actor.permissions.has(P.ManageGuild));
   if(this.busy.has(g.id))throw new RuleError('Ranking em atualização. Tente novamente.');
   this.busy.add(g.id);
   try{
    const me=await g.members.fetchMe({force:true}),old=this.store.get(g.id);
    if(arg.toLowerCase()==='desativar'){
     this.store.disable(g.id);if(old)await this.removeOld(g,old,me);await removeInvocation(m);await m.channel.send({content:'Ranking da staff desativado. Os totais já registrados foram preservados.',allowedMentions:noMentions});return true;
    }
    const c=await this.channel(g,m.channelId,me),roles=await this.resolveRoles(g,arg);
    if(!c.permissionsFor(actor)?.has(P.ViewChannel)||!c.permissionsFor(me)?.has(P.ManageMessages)||!m.deletable)throw new RuleError('Conceda ao Nyvox Gerenciar mensagens no canal.');
    const payload=staffRankView(await this.ranked(g,roles));
    if(!await removeInvocation(m))throw new RuleError('Não foi possível apagar o comando.');
    const previous=old?.channel===c.id?await c.messages.fetch(old.message).catch(()=>null):null;
    const posted=previous?.author.id===me.id?await previous.edit(payload):await c.send({...payload,nonce:m.id,enforceNonce:true});
    this.store.configure(g.id,c.id,posted.id,roles);
    if(old&&old.channel!==c.id)await this.removeOld(g,old,me);
   }finally{this.busy.delete(g.id);}
  }catch(e){await m.channel.send({content:e instanceof RuleError?'⚠️ '+e.message:'❌ Não foi possível publicar o ranking da staff.',allowedMentions:noMentions}).catch(()=>{});}
  return true;
 }
 private async refresh(g:Guild){
  const cfg=this.store.get(g.id);if(!cfg||this.busy.has(g.id))return;
  this.busy.add(g.id);
  try{
   const me=await g.members.fetchMe({force:true}),c=await this.channel(g,cfg.channel,me);
   const m=await c.messages.fetch(cfg.message).catch(()=>null);
   if(m?.author.id!==me.id)return;
   const roles=this.store.roles(g.id);
   const payload=staffRankView(await this.ranked(g,roles));
   await m.edit({...payload,attachments:[]});
   this.store.configure(g.id,c.id,m.id,roles);
  }finally{this.busy.delete(g.id);}
 }
 private async tick(client:Client){
  if(this.ticking||!client.isReady())return;
  this.ticking=true;
  try{
   this.store.prune();
   for(const g of client.guilds.cache.values())if(g.available)await this.refresh(g).catch(()=>{console.warn('Ranking staff: atualização indisponível.');});
  }finally{this.ticking=false;}
 }
 attach(_client:Client){}
 async refreshPanels(client:Client){
  if(!client.isReady())return 0;
  let refreshed=0;
  for(const g of client.guilds.cache.values())if(g.available){
   const before=this.store.get(g.id)?.message;
   await this.refresh(g);
   if(before&&this.store.get(g.id)?.message!==before)refreshed++;
  }
  return refreshed;
 }
 close(){if(this.timer)clearInterval(this.timer);this.store.close();}
}
