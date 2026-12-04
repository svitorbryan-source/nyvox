import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {AuditLogEvent,ChannelType,Events,MessageFlags,PermissionFlagsBits as P,SlashCommandBuilder,escapeMarkdown} from 'discord.js';
import type {Client,Guild,ChatInputCommandInteraction,TextChannel} from 'discord.js';
import {embed} from './views.ts';
import {RuleError} from './economy.ts';
import type {Ticket} from './ticket-store.ts';
import {topicFor} from './ticket-store.ts';
export const LOG_TYPES=['punicoes','registro-de-tickets','editado','deletados','call','auto-mod','logs','avaliacao'] as const;
export type LogType=typeof LOG_TYPES[number];
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
export function logType(name:string){return LOG_TYPES.find(k=>normalize(k)===normalize(name));}
export const logsDefinition=new SlashCommandBuilder().setName('logs').setDescription('Registros administrativos do servidor').setDMPermission(false).setDefaultMemberPermissions(P.ManageGuild)
 .addSubcommand(s=>s.setName('configurar').setDescription('Vincule canais da categoria Logs, sem modificar permissões').addRoleOption(o=>o.setName('equipe').setDescription('Cargo autorizado a visualizar os registros').setRequired(true)))
 .addSubcommand(s=>s.setName('status').setDescription('Veja os canais vinculados'))
 .addSubcommand(s=>s.setName('desativar').setDescription('Desative todos os registros do servidor'));
type Config={guild:string;kind:LogType;channel:string;role:string};
export class StaffLogStore{
 private db:DatabaseSync;
 constructor(path:string){if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});this.db=new DatabaseSync(path);this.db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS nyvox_staff_logs(guild TEXT NOT NULL,kind TEXT NOT NULL,channel TEXT NOT NULL,role TEXT NOT NULL,PRIMARY KEY(guild,kind));');}
 close(){this.db.close();}
 list(g:string){return this.db.prepare('SELECT * FROM nyvox_staff_logs WHERE guild=?').all(g) as Config[];}
 get(g:string,k:LogType){return this.db.prepare('SELECT * FROM nyvox_staff_logs WHERE guild=? AND kind=?').get(g,k) as Config|undefined;}
 configure(g:string,role:string,channels:Partial<Record<LogType,string>>){this.db.exec('BEGIN IMMEDIATE');try{this.disable(g);for(const k of LOG_TYPES){const c=channels[k];if(c)this.db.prepare('INSERT INTO nyvox_staff_logs VALUES (?,?,?,?)').run(g,k,c,role);}this.db.exec('COMMIT');}catch(e){this.db.exec('ROLLBACK');throw e;}}
 disable(g:string){this.db.prepare('DELETE FROM nyvox_staff_logs WHERE guild=?').run(g);}
}
export function privateDestination(ch:TextChannel,role:string){
 const g=ch.guild,me=g.members.me,r=g.roles.cache.get(role);
 if(!me||!r||r.id===g.id||ch.permissionsFor(g.roles.everyone)?.has(P.ViewChannel)||!ch.permissionsFor(r)?.has(P.ViewChannel)||!ch.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.EmbedLinks]))return false;
 // Fail closed on other explicitly allowed audiences. Administrator access is inherent in Discord.
 for(const o of ch.permissionOverwrites.cache.values()){
  if(!o.allow.has(P.ViewChannel)||o.id===role||o.id===me.id)continue;
  if(g.roles.cache.get(o.id)?.permissions.has(P.Administrator)||o.id===g.ownerId)continue;
  return false;
 }
 return true;
}
function publicSource(g:Guild,id:string|null|undefined){
 if(!id)return false;
 const c=g.channels.cache.get(id);
 return Boolean(c&&[ChannelType.GuildText,ChannelType.GuildAnnouncement,ChannelType.GuildVoice,ChannelType.GuildStageVoice].includes(c.type)&&c.permissionsFor(g.roles.everyone)?.has(P.ViewChannel));
}
const noMentions={parse:[] as []};
export function logView(title:string,fields:ReadonlyArray<{name:string;value:string}>,time=Date.now()){
 return embed(title,'Registro administrativo • Nyvox').addFields(fields.map(f=>({name:f.name,value:f.value.slice(0,1024)||'Não disponível'}))).setTimestamp(time).setFooter({text:'Nyvox • Logs'});
}
const user=(id:string|null|undefined)=>id&&/^\d{17,20}$/.test(id)?'<@'+id+'>':'Não identificado';
const channel=(id:string|null|undefined)=>id?'<#'+id+'>':'Não disponível';
const pending=new Map<string,number>();
export class StaffLogs{
 store:StaffLogStore;
 constructor(store:StaffLogStore){this.store=store;}
 async emit(g:Guild,k:LogType,title:string,fields:ReadonlyArray<{name:string;value:string}>){
  const cfg=this.store.get(g.id,k);if(!cfg)return;
  const count=pending.get(g.id)??0;if(count>=20)return;
  pending.set(g.id,count+1);
  try{
   const c=await g.channels.fetch(cfg.channel,{force:true});
   const current=this.store.get(g.id,k);
   if(!current||current.channel!==cfg.channel||current.role!==cfg.role||c?.type!==ChannelType.GuildText||!privateDestination(c,cfg.role))return;
   await c.send({embeds:[logView(title,fields)],allowedMentions:noMentions});
  }catch{console.warn('Nyvox: falha ao publicar registro '+k);}
  finally{const n=(pending.get(g.id)??1)-1;if(n)pending.set(g.id,n);else pending.delete(g.id);}
 }
 ticket(g:Guild,t:Ticket,event:'aberto'|'assumido'|'encerrado'|'avaliado',rating?:number){
  const fields=[{name:'Ticket',value:t.id},{name:'Solicitante',value:user(t.owner)},{name:'Assunto',value:topicFor(t.topic)?.name??'Atendimento'},{name:'Responsável',value:user(t.claimed)}];
  if(event==='encerrado')fields.push({name:'Encerrado por',value:user(t.closed_by)},{name:'Duração',value:Math.max(0,Math.round(((t.closed??Date.now())-t.created)/60000))+' min'});
  if(event==='avaliado')fields.push({name:'Nota',value:'⭐'.repeat(rating??1)+' '+rating+'/5'});
  return this.emit(g,event==='avaliado'?'avaliacao':'registro-de-tickets','🎫 Ticket '+event,fields);
 }
 attach(client:Client){
  client.on(Events.MessageUpdate,(before,after)=>{
   if(!after.guild||!publicSource(after.guild,after.channelId)||after.author?.bot||after.webhookId||!after.editedTimestamp||(!before.partial&&before.content===after.content))return;
   void this.emit(after.guild,'editado','✏️ Mensagem editada',[{name:'Autor',value:user(after.author?.id)},{name:'Canal',value:channel(after.channelId)},{name:'Mensagem',value:after.id}]);
  });
  client.on(Events.MessageDelete,m=>{
   if(!m.guild||!publicSource(m.guild,m.channelId)||m.author?.bot||m.webhookId)return;
   void this.emit(m.guild,'deletados','🗑️ Mensagem excluída',[{name:'Autor original',value:user(m.author?.id)},{name:'Canal',value:channel(m.channelId)},{name:'Mensagem',value:m.id}]);
  });
  client.on(Events.MessageBulkDelete,(messages,c)=>{
   if(!('guild' in c)||!publicSource(c.guild,c.id))return;
   void this.emit(c.guild,'deletados','🗑️ Exclusão em lote',[{name:'Canal',value:channel(c.id)},{name:'Quantidade',value:String(messages.size)}]);
  });
  client.on(Events.VoiceStateUpdate,(a,b)=>{
   if(a.channelId===b.channelId||b.member?.user.bot)return;
   const from=publicSource(b.guild,a.channelId),to=publicSource(b.guild,b.channelId);
   if(!from&&!to)return;
   void this.emit(b.guild,'call',from&&to?'🔊 Mudança de call':to?'🔊 Entrada em call':'🔇 Saída de call',[{name:'Membro',value:user(b.id)},{name:'Origem pública',value:from?channel(a.channelId):'—'},{name:'Destino público',value:to?channel(b.channelId):'—'}]);
  });
  client.on(Events.AutoModerationActionExecution,e=>{
   if(e.channelId&&!publicSource(e.guild,e.channelId))return;
   void this.emit(e.guild,'auto-mod','🛡️ Ação do AutoMod',[{name:'Membro',value:user(e.userId)},{name:'Canal',value:channel(e.channelId)},{name:'Regra',value:e.ruleId},{name:'Ação do Discord',value:String(e.action.type)}]);
  });
  client.on(Events.GuildAuditLogEntryCreate,(e,g)=>{
   const punish=new Map<number,string>([[AuditLogEvent.MemberKick,'Expulsão'],[AuditLogEvent.MemberBanAdd,'Banimento'],[AuditLogEvent.MemberBanRemove,'Desbanimento']]);
   const timeout=e.action===AuditLogEvent.MemberUpdate&&e.changes?.some(c=>c.key==='communication_disabled_until');
   const label=punish.get(e.action)??(timeout?'Alteração de timeout':undefined);
   if(label){void this.emit(g,'punicoes','⚖️ '+label,[{name:'Responsável',value:user(e.executorId)},{name:'Membro',value:user(e.targetId)},{name:'Registro Discord',value:e.id}]);return;}
   const admin=new Map<number,string>([[AuditLogEvent.ChannelCreate,'Canal criado'],[AuditLogEvent.ChannelUpdate,'Canal alterado'],[AuditLogEvent.ChannelDelete,'Canal excluído'],[AuditLogEvent.RoleCreate,'Cargo criado'],[AuditLogEvent.RoleUpdate,'Cargo alterado'],[AuditLogEvent.RoleDelete,'Cargo excluído'],[AuditLogEvent.GuildUpdate,'Servidor alterado'],[AuditLogEvent.MemberRoleUpdate,'Cargos de membro alterados']]);
   const action=admin.get(e.action);if(action)void this.emit(g,'logs','📋 '+action,[{name:'Responsável',value:user(e.executorId)},{name:'Registro Discord',value:e.id}]);
  });
 }
 async interaction(i:ChatInputCommandInteraction){
  if(i.commandName!=='logs')return false;
  try{
   if(!i.guild||!i.memberPermissions?.has(P.ManageGuild))throw new RuleError('Somente quem pode gerenciar o servidor pode configurar logs.');
   const g=i.guild,sub=i.options.getSubcommand();
   if(sub==='desativar'){this.store.disable(g.id);await i.reply({content:'Registros desativados.',flags:MessageFlags.Ephemeral});return true;}
   if(sub==='status'){const rows=this.store.list(g.id);await i.reply({content:rows.map(x=>x.kind+': '+channel(x.channel)).join('\n')||'Nenhum canal configurado.',flags:MessageFlags.Ephemeral,allowedMentions:noMentions});return true;}
   if(sub!=='configurar')throw new RuleError('Comando inválido.');
   await i.deferReply({flags:MessageFlags.Ephemeral});
   const role=i.options.getRole('equipe',true);
   if(role.id===g.id)throw new RuleError('Selecione um cargo privado de equipe.');
   await g.members.fetchMe({force:true});
   const all=await g.channels.fetch();
   const cats=all.filter(c=>c?.type===ChannelType.GuildCategory&&normalize(c.name)==='logs');
   if(cats.size!==1)throw new RuleError('É necessário exatamente uma categoria chamada Logs.');
   const category=cats.first()!;
   const mapped:Partial<Record<LogType,string>>={},issues:string[]=[];
   for(const k of LOG_TYPES){
    const matches=[...all.values()].filter((c):c is TextChannel=>c?.type===ChannelType.GuildText&&c.parentId===category.id&&logType(c.name)===k);
    if(matches.length!==1||!privateDestination(matches[0],role.id)){issues.push(k);continue;}
    mapped[k]=matches[0].id;
   }
   if(!Object.keys(mapped).length)throw new RuleError('Nenhum canal privado válido. Permita acesso ao cargo escolhido e ao Nyvox, não ao @everyone ou outros cargos comuns.');
   this.store.configure(g.id,role.id,mapped);
   await i.editReply({content:'✅ Logs configurados:\n'+Object.entries(mapped).map(([k,c])=>k+': '+channel(c)).join('\n')+(issues.length?'\nNão vinculados (ausentes, duplicados ou permissões incompatíveis): '+issues.join(', '):'')+'\nPara punições e auditoria, conceda Ver registro de auditoria ao Nyvox. AutoMod depende das regras nativas do Discord.',allowedMentions:noMentions});
  }catch(e){const msg=e instanceof RuleError?e.message:'Não foi possível configurar os logs.';if(i.deferred||i.replied)await i.editReply(msg).catch(()=>{});else await i.reply({content:msg,flags:MessageFlags.Ephemeral}).catch(()=>{});}
  return true;
 }
}
