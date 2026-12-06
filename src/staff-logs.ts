import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {AuditLogEvent,ChannelType,Events,MessageFlags,PermissionFlagsBits as P,OverwriteType,SlashCommandBuilder,escapeMarkdown} from 'discord.js';
import type {Client,Guild,ChatInputCommandInteraction,TextChannel,Message} from 'discord.js';
import {embed} from './views.ts';
import {RuleError} from './economy.ts';
import {removeInvocation} from './command-cleanup.ts';
import type {Ticket} from './ticket-store.ts';
import {topicFor} from './ticket-store.ts';
export const LOG_TYPES=['punicoes','registro-de-tickets','editado','deletados','call','auto-mod','logs','avaliacao'] as const;
export type LogType=typeof LOG_TYPES[number];
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
export function resolveLogRoles(raw:string,roles:readonly {id:string;name:string}[]){
 const tokens=raw.trim().split(/\s*,\s*/).flatMap(s=>/^(?:<@&\d{17,20}>\s*)+$/.test(s)?s.match(/<@&\d{17,20}>/g)!:[s]);
 if(!tokens.length||tokens.length>8)throw new RuleError('Selecione de 1 a 8 cargos.');
 return [...new Set(tokens.map(t=>{const id=/^<@&(\d{17,20})>$/.exec(t.trim())?.[1]??(/^\d{17,20}$/.test(t.trim())?t.trim():undefined);const found=roles.filter(r=>id?r.id===id:r.name.toLowerCase()===t.trim().toLowerCase());if(found.length!==1)throw new RuleError('Cargo não encontrado ou nome duplicado. Use a menção ou o ID.');return found[0].id;}))];
}
export function logType(name:string){return LOG_TYPES.find(k=>normalize(k)===normalize(name));}
export const logsDefinition=new SlashCommandBuilder().setName('logs').setDescription('Registros administrativos do servidor').setDMPermission(false).setDefaultMemberPermissions(P.ManageGuild)
 .addSubcommand(s=>{
  s.setName('configurar').setDescription('Vincule os canais de logs aos cargos autorizados').addRoleOption(o=>o.setName('equipe').setDescription('Cargo principal da equipe').setRequired(true));
  for(let n=2;n<=8;n++)s.addRoleOption(o=>o.setName('equipe'+n).setDescription('Outro cargo autorizado (opcional)'));
  return s;
 })
 .addSubcommand(s=>s.setName('status').setDescription('Veja os canais vinculados'))
 .addSubcommand(s=>s.setName('desativar').setDescription('Desative todos os registros do servidor'));
type Config={guild:string;kind:LogType;channel:string;role:string};
export class StaffLogStore{
 private db:DatabaseSync;
 constructor(path:string){if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});this.db=new DatabaseSync(path);this.db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS nyvox_staff_logs(guild TEXT NOT NULL,kind TEXT NOT NULL,channel TEXT NOT NULL,role TEXT NOT NULL,PRIMARY KEY(guild,kind));');}
 close(){this.db.close();}
 list(g:string){return this.db.prepare('SELECT * FROM nyvox_staff_logs WHERE guild=?').all(g) as Config[];}
 get(g:string,k:LogType){return this.db.prepare('SELECT * FROM nyvox_staff_logs WHERE guild=? AND kind=?').get(g,k) as Config|undefined;}
 configure(g:string,role:string|readonly string[],channels:Partial<Record<LogType,string>>){const encoded=typeof role==='string'?role:[...new Set(role)].sort().join(',');this.db.exec('BEGIN IMMEDIATE');try{this.disable(g);for(const k of LOG_TYPES){const c=channels[k];if(c)this.db.prepare('INSERT INTO nyvox_staff_logs VALUES (?,?,?,?)').run(g,k,c,encoded);}this.db.exec('COMMIT');}catch(e){this.db.exec('ROLLBACK');throw e;}}
 disable(g:string){this.db.prepare('DELETE FROM nyvox_staff_logs WHERE guild=?').run(g);}
}
export function destinationIssue(ch:TextChannel,roles:string|readonly string[]){
 const g=ch.guild,me=g.members.me;
 const allowed=new Set(typeof roles==='string'?roles.split(','):roles);
 const everyone=ch.permissionOverwrites.cache.get(g.id);
 if(!everyone?.deny.has(P.ViewChannel)||ch.permissionsFor(g.roles.everyone)?.has(P.ViewChannel))return '@everyone precisa ter Ver canal negado';
 if(!me||!ch.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.EmbedLinks]))return 'Nyvox precisa de Ver canal, Enviar mensagens e Inserir links';
 if(allowed.has(g.id)||!allowed.size)return 'cargo de equipe inválido';
 const selected=[...allowed].map(id=>g.roles.cache.get(id)).filter(r=>r!==undefined&&!r.managed);
 if(selected.length!==allowed.size||!selected.some(r=>r&&ch.permissionsFor(r)?.has(P.ViewChannel)))return 'nenhum cargo selecionado consegue ver o canal';
 // Explicit role allow-list, plus native administrators and the bot's own managed integration role.
 for(const o of ch.permissionOverwrites.cache.values()){
  if(!o.allow.has(P.ViewChannel))continue;
  if(o.type===OverwriteType.Member){
   if(o.id===me.id||o.id===g.ownerId)continue;
   return 'acesso individual não autorizado (ID '+o.id+')';
  }
  const role=g.roles.cache.get(o.id);
  if(!role)return 'cargo de acesso não identificado (ID '+o.id+')';
  if(role.id!==g.id&&(role.permissions.has(P.Administrator)||role.managed&&role.tags?.botId===me.id||allowed.has(role.id)&&!role.managed))continue;
  return 'cargo adicional não selecionado: '+escapeMarkdown(role.name).slice(0,80);
 }
 return null;
}
export function privateDestination(ch:TextChannel,roles:string|readonly string[]){return destinationIssue(ch,roles)===null;}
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
   const ownCase=e.executorId===client.user?.id&&/^Nyvox mod #[0-9a-f]{16} por \d{17,20}: /.test(e.reason??'');
   if(label){if(!ownCase)void this.emit(g,'punicoes','⚖️ '+label,[{name:'Responsável',value:user(e.executorId)},{name:'Membro',value:user(e.targetId)},{name:'Registro Discord',value:e.id}]);return;}
   const admin=new Map<number,string>([[AuditLogEvent.ChannelCreate,'Canal criado'],[AuditLogEvent.ChannelUpdate,'Canal alterado'],[AuditLogEvent.ChannelDelete,'Canal excluído'],[AuditLogEvent.RoleCreate,'Cargo criado'],[AuditLogEvent.RoleUpdate,'Cargo alterado'],[AuditLogEvent.RoleDelete,'Cargo excluído'],[AuditLogEvent.GuildUpdate,'Servidor alterado'],[AuditLogEvent.MemberRoleUpdate,'Cargos de membro alterados']]);
   const action=admin.get(e.action);if(action&&!(ownCase&&e.action===AuditLogEvent.MemberRoleUpdate))void this.emit(g,'logs','📋 '+action,[{name:'Responsável',value:user(e.executorId)},{name:'Registro Discord',value:e.id}]);
  });
 }
 async configureGuild(g:Guild,roleIds:readonly string[]){
   await g.roles.fetch();
   const ids=[...new Set(roleIds)];
   if(!ids.length||ids.length>8||ids.some(id=>id===g.id||!g.roles.cache.has(id)||g.roles.cache.get(id)?.managed))throw new RuleError('Selecione apenas cargos de equipe, não @everyone nem cargos de integração.');
   await g.members.fetchMe({force:true});
   const all=await g.channels.fetch();
   const cats=all.filter(c=>c?.type===ChannelType.GuildCategory&&normalize(c.name)==='logs');
   if(cats.size!==1)throw new RuleError('É necessário exatamente uma categoria chamada Logs.');
   const category=cats.first()!;
   const mapped:Partial<Record<LogType,string>>={},issues:string[]=[];
   for(const k of LOG_TYPES){
    const matches=[...all.values()].filter((c):c is TextChannel=>c?.type===ChannelType.GuildText&&c.parentId===category.id&&logType(c.name)===k);
    if(matches.length!==1){issues.push(k+': '+(matches.length?'duplicado':'ausente'));continue;}
    const issue=destinationIssue(matches[0],ids);if(issue){issues.push(k+': '+issue);continue;}
    mapped[k]=matches[0].id;
   }
   if(!Object.keys(mapped).length)throw new RuleError('Nenhum canal válido:\n'+issues.join('\n').slice(0,1500)+'\nSelecione todos os cargos de equipe que têm acesso.');
   this.store.configure(g.id,ids,mapped);
   return '✅ Logs configurados:\n'+Object.entries(mapped).map(([k,c])=>k+': '+channel(c)).join('\n')+(issues.length?'\nNão vinculados (ausentes, duplicados ou permissões incompatíveis): '+issues.join('\n').slice(0,900):'')+'\nPara punições e auditoria, conceda Ver registro de auditoria ao Nyvox. AutoMod depende das regras nativas do Discord.';
 }
 status(g:string){const rows=this.store.list(g);return rows.length?rows.map(x=>x.kind+': '+channel(x.channel)).join('\n')+'\nCargos autorizados: '+rows[0].role.split(',').map(id=>'<@&'+id+'>').join(', '):'Nenhum canal configurado.';}
 async prefix(m:Message<true>){
  const match=/^\.\s*logs?(?:\s+([\s\S]*))?$/i.exec(m.content.trim());if(!match)return false;
  const send=async(content:string)=>{await m.author.send({content,allowedMentions:noMentions}).catch(()=>{});};
  try{
   const actor=await m.guild.members.fetch({user:m.author.id,force:true});
   if(!actor.permissions.has(P.ManageGuild))throw new RuleError('Você precisa de Gerenciar servidor.');
   if(!await removeInvocation(m))throw new RuleError('Conceda Gerenciar mensagens ao Nyvox neste canal.');
   const raw=(match[1]??'status').trim(),g=m.guild;
   if(/^status$/i.test(raw)){await send(this.status(g.id));return true;}
   if(/^desativar$/i.test(raw)){this.store.disable(g.id);await send('Registros desativados.');return true;}
   const cfg=/^configurar\s+([\s\S]+)$/i.exec(raw);
   if(!cfg)throw new RuleError('Use .logs configurar @Staff, @Suporte (ou IDs/nomes separados por vírgula), .logs status ou .logs desativar.');
   await g.roles.fetch();const ids=resolveLogRoles(cfg[1],[...g.roles.cache.values()]);
   await send(await this.configureGuild(g,ids));
  }catch(e){await send(e instanceof RuleError?e.message:'Não foi possível configurar os logs.');}
  return true;
 }
 async interaction(i:ChatInputCommandInteraction){
  if(i.commandName!=='logs')return false;
  try{
   if(!i.guild||!i.memberPermissions?.has(P.ManageGuild))throw new RuleError('Somente quem pode gerenciar o servidor pode configurar logs.');
   const g=i.guild,sub=i.options.getSubcommand();
   if(sub==='desativar'){this.store.disable(g.id);await i.reply({content:'Registros desativados.',flags:MessageFlags.Ephemeral});return true;}
   if(sub==='status'){await i.reply({content:this.status(g.id),flags:MessageFlags.Ephemeral,allowedMentions:noMentions});return true;}
   if(sub!=='configurar')throw new RuleError('Comando inválido.');
   await i.deferReply({flags:MessageFlags.Ephemeral});
   const role=i.options.getRole('equipe',true);
   const roles=[role,...Array.from({length:7},(_,n)=>i.options.getRole('equipe'+(n+2))).filter(r=>r!==null)];
   await i.editReply({content:await this.configureGuild(g,roles.map(r=>r.id)),allowedMentions:noMentions});
  }catch(e){const msg=e instanceof RuleError?e.message:'Não foi possível configurar os logs.';if(i.deferred||i.replied)await i.editReply(msg).catch(()=>{});else await i.reply({content:msg,flags:MessageFlags.Ephemeral}).catch(()=>{});}
  return true;
 }
}
