import {onClientReady} from './ready.ts';
import {DatabaseSync} from 'node:sqlite';
import {AuditLogEvent,ChannelType,ContainerBuilder,Events,GatewayIntentBits,GuildVerificationLevel,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import type {Client,Guild,Message,TextChannel} from 'discord.js';
import {panelText,panelSeparator} from './panel-style.ts';
import {RuleError} from './economy.ts';
import {removeInvocation} from './command-cleanup.ts';
import {performance} from 'node:perf_hooks';
import {ownerFor} from './owners.ts';
import {SpamWindow,hasExternalLink} from './guard-filters.ts';

const noMentions={parse:[] as []},minute=60000,windowMs=20000;
export const GUARD_SWITCHES=['raid','nuke','young','spam','links'] as const;
export type GuardSwitch=typeof GUARD_SWITCHES[number];
export function guardSwitch(v:string):v is GuardSwitch{return (GUARD_SWITCHES as readonly string[]).includes(v);}
export type GuardConfig={guild:string;channel:string;raid:number;nuke:number;young:number;spam:number;links:number};
type Lock={guild:string;previous:number;until:number};
export class GuardStore{
 private db:DatabaseSync;
 constructor(path:string){
  this.db=new DatabaseSync(path);
  this.db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS nyvox_guard(guild TEXT PRIMARY KEY,channel TEXT NOT NULL,raid INTEGER NOT NULL DEFAULT 0,nuke INTEGER NOT NULL DEFAULT 0,young INTEGER NOT NULL DEFAULT 0,spam INTEGER NOT NULL DEFAULT 0,links INTEGER NOT NULL DEFAULT 0); CREATE TABLE IF NOT EXISTS nyvox_guard_lock(guild TEXT PRIMARY KEY,previous INTEGER NOT NULL,until INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS nyvox_guard_backup(id INTEGER PRIMARY KEY,guild TEXT NOT NULL,created INTEGER NOT NULL,body TEXT NOT NULL); CREATE INDEX IF NOT EXISTS nyvox_guard_backup_guild ON nyvox_guard_backup(guild,id DESC);');
  const columns=this.db.prepare('PRAGMA table_info(nyvox_guard)').all();
  for(const k of ['spam','links'] as const)if(!columns.some(c=>c.name===k))this.db.exec('ALTER TABLE nyvox_guard ADD COLUMN '+k+' INTEGER NOT NULL DEFAULT 0');
 }
 close(){this.db.close();}
 get(g:string){return this.db.prepare('SELECT * FROM nyvox_guard WHERE guild=?').get(g) as GuardConfig|undefined;}
 configure(g:string,c:string){this.db.prepare('INSERT INTO nyvox_guard(guild,channel) VALUES(?,?) ON CONFLICT(guild) DO UPDATE SET channel=excluded.channel').run(g,c);}
 toggle(g:string,k:GuardSwitch,enabled:boolean){
  if(!guardSwitch(k)||!this.get(g))throw new RuleError('Configure o canal privado primeiro.');
  this.db.prepare('UPDATE nyvox_guard SET '+k+'=? WHERE guild=?').run(Number(enabled),g);
 }
 lock(g:string){return this.db.prepare('SELECT * FROM nyvox_guard_lock WHERE guild=?').get(g) as Lock|undefined;}
 locks(){return this.db.prepare('SELECT * FROM nyvox_guard_lock').all() as Lock[];}
 hold(g:string,previous:number,until:number){return this.db.prepare('INSERT OR IGNORE INTO nyvox_guard_lock VALUES(?,?,?)').run(g,previous,until).changes===1;}
 release(g:string){this.db.prepare('DELETE FROM nyvox_guard_lock WHERE guild=?').run(g);}
 save(g:string,body:string,now=Date.now()){
  if(Buffer.byteLength(body)>1000000)throw new RuleError('Backup excede 1 MB.');
  this.db.exec('BEGIN IMMEDIATE');
  try{this.db.prepare('INSERT INTO nyvox_guard_backup(guild,created,body) VALUES(?,?,?)').run(g,now,body);this.db.prepare('DELETE FROM nyvox_guard_backup WHERE guild=? AND id NOT IN (SELECT id FROM nyvox_guard_backup WHERE guild=? ORDER BY id DESC LIMIT 3)').run(g,g);this.db.exec('COMMIT');}
  catch(e){this.db.exec('ROLLBACK');throw e;}
 }
 latest(g:string){return this.db.prepare('SELECT created,body FROM nyvox_guard_backup WHERE guild=? ORDER BY id DESC LIMIT 1').get(g) as {created:number;body:string}|undefined;}
}
export class BurstWindow{
 private data=new Map<string,number[]>();
 hit(key:string,threshold:number,now=Date.now()){
  this.prune(now);const a=this.data.get(key)??[];a.push(now);
  if(a.length>=threshold){this.data.delete(key);return true;}
  if(this.data.size<2000||this.data.has(key))this.data.set(key,a);return false;
 }
 prune(now=Date.now()){for(const [key,a] of this.data){const live=a.filter(t=>now-t<windowMs&&t<=now);if(live.length)this.data.set(key,live);else this.data.delete(key);}}
}
const destructive=new Set<number>([AuditLogEvent.ChannelDelete,AuditLogEvent.RoleDelete,AuditLogEvent.ChannelOverwriteDelete,AuditLogEvent.MemberBanAdd,AuditLogEvent.MemberKick,AuditLogEvent.WebhookCreate]);
export function destructiveAction(action:number){return destructive.has(action);}
export function guardPanel(title:string,body:string){
 return {components:[new ContainerBuilder().addTextDisplayComponents(panelText('## '+title)).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText(body))],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
export function canManageGuard(ownerId:string,user:string,registered:boolean,admin:boolean){return ownerId===user||(registered&&admin);}
export async function ownerGuild(g:Guild,user:string){
 const fresh=await g.fetch();
 if(fresh.ownerId===user)return fresh;
 const registered=Boolean(ownerFor(user));
 const member=registered?await fresh.members.fetch({user,force:true}).catch(()=>null):null;
 if(!canManageGuard(fresh.ownerId,user,registered,Boolean(member&&!member.user.bot&&member.permissions.has(P.Administrator))))throw new RuleError('Acesso exclusivo ao proprietário do servidor ou aos donos cadastrados do Nyvox com Administrador.');
 return fresh;
}
export async function privateAlertChannel(g:Guild,id:string):Promise<TextChannel>{
 const c=await g.channels.fetch(id,{force:true}),me=await g.members.fetchMe();
 if(c?.type!==ChannelType.GuildText||c.guildId!==g.id||c.permissionsFor(g.roles.everyone)?.has(P.ViewChannel)!==false||!c.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages]))throw new RuleError('Escolha um canal de texto privado, invisível para @everyone e acessível ao Nyvox.');
 return c;
}
let lastCpu=process.cpuUsage(),lastTime=performance.now(),cpu=0;
export function guardStatus(client:Client){
 const now=performance.now(),delta=now-lastTime;
 if(delta>=1000){const usage=process.cpuUsage(lastCpu);cpu=Math.round((usage.user+usage.system)/1000/delta*1000)/10;lastCpu=process.cpuUsage();lastTime=now;}
 return {online:client.isReady(),ping:Number.isFinite(client.ws.ping)&&client.ws.ping>=0?Math.round(client.ws.ping):null,uptime:Math.floor(process.uptime()),ram:Math.round(process.memoryUsage().rss/1048576),cpu};
}
export class Guard{
 private burst=new BurstWindow();
 private busy=new Set<string>();
 private alerts=new Map<string,number>();
 private timer?:ReturnType<typeof setInterval>;
 private backing=new Set<string>();
 readonly store:GuardStore;
 readonly blocked:(g:string,c:string)=>boolean;
 private spam=new SpamWindow();
 constructor(store:GuardStore,blocked:(g:string,c:string)=>boolean){this.store=store;this.blocked=blocked;}
 async configure(g:Guild,id:string){if(this.blocked(g.id,id))throw new RuleError('Canal incompatível com o Guard.');await privateAlertChannel(g,id);this.store.configure(g.id,id);}
 async toggle(g:Guild,k:GuardSwitch,on:boolean){
  const cfg=this.store.get(g.id);if(!cfg)throw new RuleError('Configure um canal privado primeiro.');
  if(on){
   if(this.blocked(g.id,cfg.channel))throw new RuleError('Canal incompatível.');
   await privateAlertChannel(g,cfg.channel);
   const me=await g.members.fetchMe();
   if((k==='raid'||k==='young')&&!g.client.options.intents.has(GatewayIntentBits.GuildMembers))throw new RuleError('Ative o evento GuildMembers na hospedagem e no Discord.');
   if(k==='raid'&&!me.permissions.has(P.ManageGuild))throw new RuleError('O Nyvox precisa de Gerenciar servidor.');
   if(k==='nuke'&&!me.permissions.has(P.ViewAuditLog))throw new RuleError('O Nyvox precisa de Ver registro de auditoria.');
   if((k==='spam'||k==='links')&&!me.permissions.has(P.ManageMessages))throw new RuleError('O Nyvox precisa de Gerenciar mensagens.');
  }
  this.store.toggle(g.id,k,on);
  if(k==='raid'&&!on)await this.restore(g,true);
 }
 async filter(m:Message<true>,edited=false){
  if(m.author.bot||m.webhookId||m.system||!m.member||m.author.id===m.guild.ownerId||ownerFor(m.author.id)||m.member.permissions.any([P.Administrator,P.ManageGuild,P.ManageMessages,P.ModerateMembers,P.KickMembers,P.BanMembers]))return false;
  const cfg=this.store.get(m.guildId);
  if(!cfg||(!cfg.spam&&!cfg.links)||cfg.channel===m.channelId||this.blocked(m.guildId,m.channelId))return false;
  // Only ordinary public text channels: never interfere with tickets or private staff channels.
  if(m.channel.type!==ChannelType.GuildText||!m.channel.permissionsFor(m.guild.roles.everyone)?.has(P.ViewChannel))return false;
  const spam=Boolean(cfg.spam&&!edited&&this.spam.hit(m.guildId+':'+m.channelId+':'+m.author.id));
  const links=Boolean(cfg.links&&hasExternalLink(m.content));
  if(!spam&&!links)return false;
  const kind=links?'Bloqueador de links':'Anti-Spam';
  if(!m.deletable){void this.alert(m.guild,kind,'Mensagem detectada, mas o Nyvox não pode removê-la. Confira as permissões.');return true;}
  try{await m.delete();void this.alert(m.guild,kind,'Mensagem removida no canal <#'+m.channelId+'>. Membro: '+m.author.id+'. Nenhuma punição automática.');}
  catch{void this.alert(m.guild,kind,'Falha ao remover mensagem no canal <#'+m.channelId+'>. Confira as permissões.');}
  return true;
 }
 async alert(g:Guild,kind:string,body:string){
  const cfg=this.store.get(g.id);if(!cfg||this.blocked(g.id,cfg.channel))return;
  const key=g.id+':'+kind,now=Date.now();if((this.alerts.get(key)??0)>now-minute)return;
  this.alerts.set(key,now);
  try{const c=await privateAlertChannel(g,cfg.channel);await c.send(guardPanel('Nyvox Guard • '+kind,body));}
  catch{console.warn('Nyvox Guard: alerta não entregue.');}
 }
 async raid(g:Guild){
  if(this.busy.has(g.id))return;this.busy.add(g.id);
  try{
   const cfg=this.store.get(g.id);if(!cfg?.raid||this.store.lock(g.id))return;
   const fresh=await g.fetch(),me=await g.members.fetchMe();
   if(!this.store.get(g.id)?.raid||!me.permissions.has(P.ManageGuild))return;
   if(fresh.verificationLevel>=GuildVerificationLevel.High){await this.alert(g,'Anti-Raid','Entradas em massa detectadas. O nível de verificação já está elevado.');return;}
   const until=Date.now()+10*minute;
   if(!this.store.hold(g.id,fresh.verificationLevel,until))return;
   try{await fresh.setVerificationLevel(GuildVerificationLevel.High,'Nyvox Guard: proteção temporária contra raid');}
   catch{await this.alert(g,'Anti-Raid','Entradas em massa detectadas. Não foi possível confirmar a elevação da verificação; confira o servidor.');return;}
   await this.alert(g,'Anti-Raid','8 entradas em 20 segundos. Verificação elevada por 10 minutos; nenhum membro foi expulso.');
  }finally{this.busy.delete(g.id);}
 }
 async restore(g:Guild,force=false){
  if(this.busy.has(g.id))return;const lock=this.store.lock(g.id);if(!lock||(!force&&lock.until>Date.now()))return;
  this.busy.add(g.id);
  try{
   const fresh=await g.fetch();
   if(fresh.verificationLevel===GuildVerificationLevel.High)await fresh.setVerificationLevel(lock.previous as GuildVerificationLevel,'Nyvox Guard: fim da proteção temporária');
   this.store.release(g.id);
  }catch{console.warn('Nyvox Guard: restauração de verificação pendente.');}
  finally{this.busy.delete(g.id);}
 }
 async backup(g:Guild){
  if(this.backing.has(g.id))throw new RuleError('Backup em andamento.');
  this.backing.add(g.id);
  try{
   const fresh=await g.fetch(),roles=await fresh.roles.fetch(),channels=await fresh.channels.fetch();
   const data={version:1,guild:fresh.id,created:new Date().toISOString(),verification:fresh.verificationLevel,
    roles:roles.map(r=>({id:r.id,name:r.name,color:r.color,position:r.position,permissions:r.permissions.bitfield.toString(),managed:r.managed,hoist:r.hoist,mentionable:r.mentionable})),
    channels:[...channels.values()].filter(c=>c!==null).map(c=>({id:c.id,name:c.name,type:c.type,parent:c.parentId,position:c.rawPosition,overwrites:'permissionOverwrites' in c?c.permissionOverwrites.cache.map(o=>({id:o.id,type:o.type,allow:o.allow.bitfield.toString(),deny:o.deny.bitfield.toString()})):[]}))};
   const body=JSON.stringify(data,null,2);this.store.save(g.id,body);return body;
  }finally{this.backing.delete(g.id);}
 }
 attach(client:Client){
  client.on(Events.GuildMemberAdd,m=>{
   if(m.user.bot)return;const cfg=this.store.get(m.guild.id);if(!cfg)return;
   if(cfg.raid&&this.burst.hit('join:'+m.guild.id,8))void this.raid(m.guild).catch(()=>{console.warn('Nyvox Guard: falha anti-raid.');});
   if(cfg.young&&Date.now()-m.user.createdTimestamp<7*86400000)void this.alert(m.guild,'Conta recente','Entrada de conta com menos de 7 dias: '+m.id+'. Revisão manual recomendada.');
  });
  client.on(Events.GuildAuditLogEntryCreate,(entry,g)=>{
   const cfg=this.store.get(g.id);if(!cfg?.nuke||!entry.executorId||entry.executorId===client.user?.id||!destructiveAction(entry.action))return;
   if(this.burst.hit('audit:'+g.id+':'+entry.executorId,3))void this.alert(g,'Anti-Nuke','3 ações sensíveis em 20 segundos pelo executor '+entry.executorId+'. Revise os registros de auditoria. Nenhuma punição automática aplicada.');
  });
  client.on(Events.MessageUpdate,(_old,m)=>{if(!m.partial&&m.inGuild())void this.filter(m,true).catch(()=>console.warn('Nyvox Guard: falha ao verificar edição.'));});
  const tick=()=>{if(!client.isReady())return;this.burst.prune();this.spam.prune();for(const [k,t] of this.alerts)if(t<Date.now()-minute)this.alerts.delete(k);for(const l of this.store.locks()){const g=client.guilds.cache.get(l.guild);if(g?.available)void this.restore(g);}};
  onClientReady(client,tick);this.timer=setInterval(tick,30000);this.timer.unref();
 }
 close(){if(this.timer)clearInterval(this.timer);this.store.close();}
 async command(m:Message<true>){
  const match=/^\.\s*(guard|status)(?:\s+([\s\S]*))?$/i.exec(m.content.trim());if(!match)return false;
  try{
   if(match[1].toLowerCase()==='status'){
    if(!m.channel.isSendable())return true;const s=guardStatus(m.client);
    await m.channel.send(guardPanel('Nyvox • Status','Gateway: **'+(s.ping??'indisponível')+' ms**\nOnline: **'+(s.online?'Sim':'Não')+'**\nUptime: **'+s.uptime+'s**\nRAM (processo): **'+s.ram+' MB**\nCPU (processo): **'+s.cpu+'%**'));return true;
   }
   const g=await ownerGuild(m.guild,m.author.id),args=(match[2]??'status').trim().split(/\s+/),action=args[0].toLowerCase();
   let response='';
   if(action==='configurar'&&args.length===2){const id=/^<#(\d{17,20})>$/.exec(args[1])?.[1];if(!id)throw new RuleError('Use .guard configurar #canal.');await this.configure(g,id);response='Canal privado configurado.';}
   else if(guardSwitch(action)&&args.length===2&&['on','off'].includes(args[1])){await this.toggle(g,action,args[1]==='on');response=action+' '+args[1]+'.';}
   else if(action==='backup'&&args.length===1){const body=await this.backup(g);await m.author.send({content:'Backup estrutural privado. Guarde o arquivo em segurança.',files:[{attachment:Buffer.from(body),name:'nyvox-backup.json'}],allowedMentions:noMentions});response='Backup salvo e enviado.';}
   else if(action==='baixar'&&args.length===1){const b=this.store.latest(g.id);if(!b)throw new RuleError('Nenhum backup disponível.');await m.author.send({files:[{attachment:Buffer.from(b.body),name:'nyvox-backup.json'}],allowedMentions:noMentions});response='Backup enviado.';}
   else if(action==='status'&&args.length===1){const c=this.store.get(g.id);response='Canal: '+(c?'<#'+c.channel+'>':'não configurado')+'\nAnti-Raid: '+(c?.raid?'Ativo':'Inativo')+'\nAnti-Nuke: '+(c?.nuke?'Ativo':'Inativo')+'\nContas recentes: '+(c?.young?'Ativo':'Inativo')+'\nAnti-Spam: '+(c?.spam?'Ativo':'Inativo')+'\nLinks externos: '+(c?.links?'Bloqueados':'Permitidos')+'\n\n**Configuração**\n`.guard configurar #canal`\n`.guard raid on/off`\n`.guard nuke on/off`\n`.guard young on/off`\n`.guard spam on/off`\n`.guard links on/off`\n`.guard backup` • `.guard baixar`\nDashboard: https://nyvox.fadehost.app/guard';}
   else throw new RuleError('Use .guard status para ver os comandos.');
   await removeInvocation(m);await m.author.send(guardPanel('Nyvox Guard',response));
  }catch(e){await m.author.send({content:e instanceof RuleError?e.message:'Nyvox Guard: operação não concluída. Confira permissões e DMs.',allowedMentions:noMentions}).catch(()=>{});}
  return true;
 }
}
