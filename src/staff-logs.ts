import {containerPayload,logPresentation} from './container-view.ts';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {AuditLogEvent,ChannelType,Events,MessageFlags,PermissionFlagsBits as P,SlashCommandBuilder,escapeMarkdown} from 'discord.js';
import type {Client,Guild,ChatInputCommandInteraction,TextChannel,Message,VoiceState} from 'discord.js';
import {embed} from './views.ts';
import {RuleError} from './economy.ts';
import {removeInvocation} from './command-cleanup.ts';
import {messageLogView,canLogMessage,messageChanged,messageLogImage} from './message-logs.ts';
import type {Ticket} from './ticket-store.ts';
import {topicFor} from './ticket-store.ts';
export const LOG_TYPES=['punicoes','registro-de-tickets','call','auto-mod','logs','avaliacao','editados','deletados'] as const;
export type LogType=typeof LOG_TYPES[number];
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
export function resolveLogRoles(raw:string,roles:readonly {id:string;name:string}[]){
 const tokens=raw.trim().split(/\s*,\s*/).flatMap(s=>/^(?:<@&\d{17,20}>\s*)+$/.test(s)?s.match(/<@&\d{17,20}>/g)!:[s]);
 if(!tokens.length||tokens.length>8)throw new RuleError('Selecione de 1 a 8 cargos.');
 return [...new Set(tokens.map(t=>{const id=/^<@&(\d{17,20})>$/.exec(t.trim())?.[1]??(/^\d{17,20}$/.test(t.trim())?t.trim():undefined);const found=roles.filter(r=>id?r.id===id:r.name.toLowerCase()===t.trim().toLowerCase());if(found.length!==1)throw new RuleError('Cargo não encontrado ou nome duplicado. Use a menção ou o ID.');return found[0].id;}))];
}
export function logType(name:string):LogType|undefined{const n=normalize(name);if(['editado','editados','editada','editadas'].includes(n))return 'editados';if(['deletado','deletados','deletada','deletadas','excluido','excluidos','excluida','excluidas'].includes(n))return 'deletados';return LOG_TYPES.find(k=>normalize(k)===n);}
export const logsDefinition=new SlashCommandBuilder().setName('logs').setDescription('Registros administrativos do servidor').setDMPermission(false).setDefaultMemberPermissions(P.ManageGuild)
 .addSubcommand(s=>{
  return s.setName('configurar').setDescription('Vincule automaticamente os canais privados da categoria Logs');
 })
 .addSubcommand(s=>s.setName('vincular').setDescription('Vincule um tipo de log a um canal privado').addStringOption(o=>o.setName('tipo').setDescription('Tipo de registro').setRequired(true).addChoices(...LOG_TYPES.map(k=>({name:k,value:k})))).addChannelOption(o=>o.setName('canal').setDescription('Canal de destino').addChannelTypes(ChannelType.GuildText).setRequired(true)))
 .addSubcommand(s=>s.setName('status').setDescription('Veja os canais vinculados'))
 .addSubcommand(s=>s.setName('desativar').setDescription('Desative todos os registros do servidor'));
type Config={guild:string;kind:LogType;channel:string;role:string};
export class StaffLogStore{
 private db:DatabaseSync;
 constructor(path:string){if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});this.db=new DatabaseSync(path);this.db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS nyvox_staff_logs(guild TEXT NOT NULL,kind TEXT NOT NULL,channel TEXT NOT NULL,role TEXT NOT NULL,PRIMARY KEY(guild,kind));');this.db.exec("INSERT OR IGNORE INTO nyvox_staff_logs(guild,kind,channel,role) SELECT guild,'editados',channel,role FROM nyvox_staff_logs WHERE kind='editado'; DELETE FROM nyvox_staff_logs WHERE kind='editado';");}
 close(){this.db.close();}
 list(g:string){return this.db.prepare('SELECT * FROM nyvox_staff_logs WHERE guild=?').all(g) as Config[];}
 get(g:string,k:LogType){return this.db.prepare('SELECT * FROM nyvox_staff_logs WHERE guild=? AND kind=?').get(g,k) as Config|undefined;}
 configure(g:string,role:string|readonly string[],channels:Partial<Record<LogType,string>>){const encoded=typeof role==='string'?role:[...new Set(role)].sort().join(',');this.db.exec('BEGIN IMMEDIATE');try{this.disable(g);for(const k of LOG_TYPES){const c=channels[k];if(c)this.db.prepare('INSERT INTO nyvox_staff_logs VALUES (?,?,?,?)').run(g,k,c,encoded);}this.db.exec('COMMIT');}catch(e){this.db.exec('ROLLBACK');throw e;}}
 link(g:string,k:LogType,c:string){this.db.prepare("INSERT INTO nyvox_staff_logs VALUES (?,?,?,?) ON CONFLICT(guild,kind) DO UPDATE SET channel=excluded.channel,role=excluded.role").run(g,k,c,'');}
 disable(g:string){this.db.prepare('DELETE FROM nyvox_staff_logs WHERE guild=?').run(g);}
}
// Discord permissions are authoritative; legacy role lists are deliberately ignored.
export function destinationIssue(ch:TextChannel,_roles?:string|readonly string[]){
 const g=ch.guild,me=g.members.me;
 const everyone=ch.permissionsFor(g.roles.everyone);
 if(!everyone||everyone.has(P.ViewChannel))return '@everyone não pode visualizar o canal de logs';
 if(!me||!ch.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.EmbedLinks]))return 'Nyvox precisa de Ver canal, Enviar mensagens e Inserir links';
 return null;
}
export function privateDestination(ch:TextChannel,roles?:string|readonly string[]){return destinationIssue(ch,roles)===null;}
function publicSource(g:Guild,id:string|null|undefined){
 if(!id)return false;
 const c=g.channels.cache.get(id);
 return Boolean(c&&[ChannelType.GuildText,ChannelType.GuildAnnouncement,ChannelType.GuildVoice,ChannelType.GuildStageVoice].includes(c.type)&&c.permissionsFor(g.roles.everyone)?.has(P.ViewChannel));
}
const noMentions={parse:[] as []};
export function logColor(title:string){
 const s=normalize(title);
 if(/excluido|banimento|banido|expuls|encerrado/.test(s)&&!/desbanimento|simulacao/.test(s))return 0xed4245;
 if(/criado|aberto|entrada|desbanimento|removido/.test(s))return 0x57f287;
 if(/warn|advertencia|silenciado|timeout|automod|saidadecall/.test(s))return 0xfee75c;
 if(/avaliado/.test(s))return 0xf0b232;
 return 0x8b5cf6;
}
export function logDuration(ms:number){
 const seconds=Math.max(0,Math.floor(ms/1000)),h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60),s=seconds%60;
 return [h?h+'h':'',m?m+'min':'',s||!h&&!m?s+'s':''].filter(Boolean).join(' ');
}
export function logView(title:string,fields:ReadonlyArray<{name:string;value:string}>,time=Date.now()){
 return embed(title,'Registro de atividade').setColor(logColor(title)).addFields(fields.map(f=>({name:f.name,value:f.value.slice(0,1024)||'Não disponível',inline:!['Motivo','Status','Nota','Canal','Alterações','Comentário','➕ Cargos adicionados','➖ Cargos removidos','Antes','Depois'].includes(f.name)&&f.value.length<80}))).setTimestamp(time).setFooter({text:'Nyvox • Logs'});
}
const user=(id:string|null|undefined)=>id&&/^\d{17,20}$/.test(id)?'<@'+id+'>':'Não identificado';
const channel=(id:string|null|undefined)=>id?'<#'+id+'>':'Não disponível';
type VoiceStatus=Pick<VoiceState,'selfMute'|'serverMute'|'selfDeaf'|'serverDeaf'|'selfVideo'|'streaming'>;
type VoiceProfile={id:string;name?:string;avatar?:string};
export class VoiceSessions{
 private sessions=new Map<string,{channel:string;since:number}>();
 transition(guild:string,id:string,from:string|null,to:string|null,now=Date.now()){
  const key=guild+':'+id,session=this.sessions.get(key);
  const duration=from&&session?.channel===from?Math.max(0,now-session.since):undefined;
  this.sessions.delete(key);
  if(to)this.sessions.set(key,{channel:to,since:now});
  return duration;
 }
 clear(guild?:string){if(!guild){this.sessions.clear();return;}for(const key of this.sessions.keys())if(key.startsWith(guild+':'))this.sessions.delete(key);}
}
export function voiceStatus(state:VoiceStatus){
 const mic=state.serverMute?'Silenciado pela equipe':state.selfMute?'Silenciado pelo membro':state.selfMute===false&&state.serverMute===false?'Ativo':'Não disponível';
 const audio=state.serverDeaf?'Áudio desativado pela equipe':state.selfDeaf?'Áudio desativado pelo membro':state.selfDeaf===false&&state.serverDeaf===false?'Ativo':'Não disponível';
 const camera=state.selfVideo===true?'Ligada':state.selfVideo===false?'Desligada':'Não disponível';
 const stream=state.streaming===true?'Ao vivo':state.streaming===false?'Sem transmissão':'Não disponível';
 return '🎤 Microfone: **'+mic+'**\n🎧 Áudio: **'+audio+'**\n📷 Câmera: **'+camera+'**\n📺 Transmissão: **'+stream+'**';
}
export function voiceLogView(profile:VoiceProfile,from:string|null,to:string|null,state:VoiceStatus,duration?:number,occupancy?:{members:number;limit:number},time=Date.now()){
 const move=Boolean(from&&to),entry=Boolean(to&&!from);
 const title=move?'🔄 Mudança de canal de voz':entry?'🎙️ Entrou na call':'🔇 Saiu da call';
 const fields=[{name:'Membro',value:(profile.name?'**'+escapeMarkdown(profile.name).replace(/@/g,'@\u200b')+'**\n':'')+user(profile.id)+' · `'+profile.id+'`',inline:false}];
 if(move){fields.push({name:'Saiu de',value:channel(from),inline:true},{name:'Entrou em',value:channel(to),inline:true});}
 else fields.push({name:'Canal',value:channel(to??from),inline:false});
 if(from)fields.push({name:move?'Tempo no canal anterior':'Tempo na call',value:duration===undefined?'Não disponível (entrada não registrada)':logDuration(duration),inline:false});
 if(to&&occupancy)fields.push({name:'Ocupação',value:occupancy.members+' '+(occupancy.members===1?'pessoa':'pessoas')+(occupancy.limit?' • limite de '+occupancy.limit:''),inline:false});
 fields.push({name:to?'Status na call':'Status ao sair',value:voiceStatus(state),inline:false});
 const view=embed(title,'Registro de voz').setColor(move?0x8b5cf6:entry?0x57f287:0xed4245).addFields(fields).setTimestamp(time).setFooter({text:'Nyvox • Voz'});
 if(profile.avatar)view.setThumbnail(profile.avatar);
 return view;
}
const pending=new Map<string,number>();
export class StaffLogs{
 store:StaffLogStore;
 private voiceSessions=new VoiceSessions();
 constructor(store:StaffLogStore){this.store=store;}
 async emit(g:Guild,k:LogType,title:string,fields:ReadonlyArray<{name:string;value:string}>,view?:ReturnType<typeof logView>,image?:()=>Promise<Buffer|undefined>){
  const cfg=this.store.get(g.id,k);if(!cfg)return;
  const count=pending.get(g.id)??0;if(count>=20)return;
  pending.set(g.id,count+1);
  try{
   const c=await g.channels.fetch(cfg.channel,{force:true});
   const current=this.store.get(g.id,k);
   if(!current||current.channel!==cfg.channel||c?.type!==ChannelType.GuildText||!privateDestination(c))return;
   const e=view??logView(title,fields),files:{name:string;attachment:Buffer}[]=[];
   if(image&&c.guild.members.me&&c.permissionsFor(c.guild.members.me)?.has(P.AttachFiles)){
    const png=await image().catch(()=>undefined);
    if(png){files.push({name:'nyvox-registro.png',attachment:png});e.setImage('attachment://nyvox-registro.png');}
   }
   if(this.store.get(g.id,k)?.channel!==c.id||!privateDestination(c))return;
   await c.send({...containerPayload([e],[],{...logPresentation(e.data.title??title),stripDescription:/^Registro de /.test(e.data.description??'')}),files,allowedMentions:noMentions});
  }catch{console.warn('Nyvox: falha ao publicar registro '+k);}
  finally{const n=(pending.get(g.id)??1)-1;if(n)pending.set(g.id,n);else pending.delete(g.id);}
 }
 ticket(g:Guild,t:Ticket,event:'aberto'|'assumido'|'encerrado'|'avaliado',rating?:number,comment?:string){
  const fields=[{name:'Ticket',value:'#'+t.id.slice(-6)},{name:'Solicitante',value:user(t.owner)},{name:'Assunto',value:topicFor(t.topic)?.name??'Atendimento'},{name:'Responsável',value:t.claimed?user(t.claimed):'Aguardando equipe'},{name:'ID do ticket',value:t.id}];
  if(event==='encerrado')fields.push({name:'Encerrado por',value:user(t.closed_by)},{name:'Duração',value:logDuration((t.closed??Date.now())-t.created)});
  if(event==='avaliado'){fields.push({name:'Nota',value:'⭐'.repeat(rating??1)+' '+rating+'/5'});if(comment?.trim())fields.push({name:'Comentário',value:escapeMarkdown(comment).replace(/@/g,'@\u200b')});}
  const title='🎫 Ticket '+event,view=logView(title,fields).setDescription('Registro de atendimento');const avatar=g.client?.users?.cache?.get(t.owner)?.displayAvatarURL({size:128});if(avatar)view.setThumbnail(avatar);return this.emit(g,event==='avaliado'?'avaliacao':'registro-de-tickets',title,fields,view);
 }
 attach(client:Client,blocked:(g:string,c:string)=>boolean=()=>false){
  const eligible=(m:import('discord.js').Message|import('discord.js').PartialMessage,k:'editados'|'deletados')=>Boolean(m.guild&&this.store.get(m.guild.id,k)&&!blocked(m.guild.id,m.channelId)&&!this.store.list(m.guild.id).some(c=>c.channel===m.channelId)&&canLogMessage(m));
  client.on(Events.MessageUpdate,(before,after)=>{
   if(!eligible(before,'editados')||!eligible(after,'editados')||!messageChanged(before,after)||!after.guild)return;
   void this.emit(after.guild,'editados','Mensagem editada',[],messageLogView('editados',before,after),()=>eligible(before,'editados')&&eligible(after,'editados')?messageLogImage('editados',before,after):Promise.resolve(undefined));
  });
  client.on(Events.MessageDelete,m=>{
   if(!eligible(m,'deletados')||!m.guild)return;
   void this.emit(m.guild,'deletados','Mensagem apagada',[],messageLogView('deletados',m),()=>eligible(m,'deletados')?messageLogImage('deletados',m):Promise.resolve(undefined));
  });
  client.on(Events.MessageBulkDelete,(messages,c)=>{
   if(!c.guild)return;
   const items=[...messages.values()].filter(m=>eligible(m,'deletados'));
   if(!items.length)return;
   void (async()=>{for(const m of items.slice(0,10)){if(!m.guild||!eligible(m,'deletados'))continue;await this.emit(m.guild,'deletados','Mensagem apagada',[],messageLogView('deletados',m),()=>eligible(m,'deletados')?messageLogImage('deletados',m):Promise.resolve(undefined));}if(items.length>10&&c.guild)await this.emit(c.guild,'deletados','🗑️ Exclusão em massa',[{name:'Canal',value:channel(c.id)},{name:'Mensagens públicas elegíveis',value:String(items.length)},{name:'Detalhes',value:'Foram exibidos até 10 registros individuais para evitar flood.'}]);})().catch(()=>{});
  });
  client.on(Events.ShardDisconnect,()=>this.voiceSessions.clear());
  client.on(Events.GuildDelete,g=>this.voiceSessions.clear(g.id));
  client.on(Events.VoiceStateUpdate,(a,b)=>{
   if(a.channelId===b.channelId||b.member?.user.bot||a.member?.user.bot)return;
   if(!this.store.get(b.guild.id,'call')){this.voiceSessions.clear(b.guild.id);return;}
   // Never expose private channels or their voice status, including moves across the public/private boundary.
   const from=publicSource(b.guild,a.channelId)?a.channelId:null,to=publicSource(b.guild,b.channelId)?b.channelId:null;
   const now=Date.now(),duration=this.voiceSessions.transition(b.guild.id,b.id,from,to,now);
   if(!from&&!to)return;
   const member=b.member??a.member,account=member?.user??client.users.cache.get(b.id);
   if(account?.bot)return;
   const profile={id:b.id,name:member?.displayName??account?.username,avatar:member?.displayAvatarURL({size:128})??account?.displayAvatarURL({size:128})};
   const destination=to?b.channel:null;
   const occupancy=destination?{members:destination.members.size,limit:destination.userLimit}:undefined;
   const view=voiceLogView(profile,from,to,to?b:a,duration,occupancy,now);
   void this.emit(b.guild,'call','Registro de voz',[],view);
  });
  client.on(Events.AutoModerationActionExecution,e=>{
   if(e.channelId&&!publicSource(e.guild,e.channelId))return;
   void this.emit(e.guild,'auto-mod','🛡️ Ação do AutoMod',[{name:'Membro',value:user(e.userId)},{name:'Canal',value:channel(e.channelId)},{name:'Regra',value:e.ruleId},{name:'Ação do Discord',value:({1:'Mensagem bloqueada',2:'Alerta enviado',3:'Timeout aplicado',4:'Interação bloqueada'} as Record<number,string>)[e.action.type]??'Ação '+e.action.type}]);
  });
  client.on(Events.GuildMemberAdd,m=>{if(m.user.bot)return;const fields=[{name:'Membro',value:user(m.id)},{name:'ID',value:m.id},{name:'Conta criada em',value:'<t:'+Math.floor(m.user.createdTimestamp/1000)+':D>'}];void this.emit(m.guild,'logs','👋 Membro entrou',fields,logView('👋 Membro entrou',fields).setColor(0x57f287).setThumbnail(m.displayAvatarURL({size:128})));});
  client.on(Events.GuildMemberRemove,m=>{if(m.user.bot)return;const fields=[{name:'Membro',value:user(m.id)},{name:'ID',value:m.id}];void this.emit(m.guild,'logs','🚪 Membro saiu',fields,logView('🚪 Membro saiu',fields).setColor(0xed4245).setThumbnail(m.user.displayAvatarURL({size:128})));});
  client.on(Events.GuildAuditLogEntryCreate,(e,g)=>{
   const punish=new Map<number,string>([[AuditLogEvent.MemberKick,'Expulsão'],[AuditLogEvent.MemberBanAdd,'Banimento'],[AuditLogEvent.MemberBanRemove,'Desbanimento']]);
   const timeout=e.action===AuditLogEvent.MemberUpdate&&e.changes?.some(c=>c.key==='communication_disabled_until');
   const label=punish.get(e.action)??(timeout?'Alteração de timeout':undefined);
   const ownCase=e.executorId===client.user?.id&&/^Nyvox mod #[0-9a-f]{16} por \d{17,20}: /.test(e.reason??'');
   const ownExtra=e.executorId===client.user?.id&&/^Nyvox • (?:unban|nick|removercargo|slowmode|renamecanal|topic|lock|unlock|hide|unhide) • \d{17,20}(?: • |$)/.test(e.reason??'');
   if(ownExtra)return;
   if(label){if(!ownCase){const fields=[{name:'Responsável',value:user(e.executorId)},{name:'Membro',value:user(e.targetId)},{name:'Motivo',value:e.reason?escapeMarkdown(e.reason).slice(0,900):'Não informado'},{name:'Registro Discord',value:e.id}];const v=logView('⚖️ '+label,fields).setDescription('Registro de moderação');const avatar=e.targetId?client.users.cache.get(e.targetId)?.displayAvatarURL({size:128}):undefined;if(avatar)v.setThumbnail(avatar);void this.emit(g,'punicoes','⚖️ '+label,fields,v);}return;}
   const admin=new Map<number,string>([[AuditLogEvent.ChannelCreate,'Canal criado'],[AuditLogEvent.ChannelUpdate,'Canal alterado'],[AuditLogEvent.ChannelDelete,'Canal excluído'],[AuditLogEvent.RoleCreate,'Cargo criado'],[AuditLogEvent.RoleUpdate,'Cargo alterado'],[AuditLogEvent.RoleDelete,'Cargo excluído'],[AuditLogEvent.GuildUpdate,'Servidor alterado'],[AuditLogEvent.MemberRoleUpdate,'Cargos de membro alterados']]);
   const nick=e.action===AuditLogEvent.MemberUpdate?e.changes?.find(c=>c.key==='nick'):undefined;
   const action=admin.get(e.action)??(nick?'Apelido alterado':undefined);if(action&&!(ownCase&&e.action===AuditLogEvent.MemberRoleUpdate)){
    const fields=[{name:'Responsável',value:user(e.executorId)}];
    if(e.targetId){
     const isChannel=[AuditLogEvent.ChannelCreate,AuditLogEvent.ChannelUpdate,AuditLogEvent.ChannelDelete].includes(e.action);
     const isRole=[AuditLogEvent.RoleCreate,AuditLogEvent.RoleUpdate,AuditLogEvent.RoleDelete].includes(e.action);
     const nameChange=e.changes?.find(c=>c.key==='name');
     const target=e.target;
     const name=target&&typeof target==='object'&&'name' in target&&typeof target.name==='string'?target.name:typeof nameChange?.new==='string'?nameChange.new:typeof nameChange?.old==='string'?nameChange.old:undefined;
     if(isChannel)fields.push({name:'Canal',value:e.action===AuditLogEvent.ChannelDelete?(name?'#'+name:'Canal excluído'):channel(e.targetId)+(name?' · '+name:'')});
     else if(isRole)fields.push({name:'Cargo',value:e.action===AuditLogEvent.RoleDelete?(name??'Cargo excluído'):'<@&'+e.targetId+'>'});
     else if(e.action===AuditLogEvent.MemberRoleUpdate){
      fields.push({name:'Membro',value:user(e.targetId)});
      for(const change of e.changes??[]){if(change.key!=='$add'&&change.key!=='$remove')continue;const raw=change.new??change.old;if(!Array.isArray(raw))continue;const roles=raw.filter(x=>x&&typeof x==='object'&&'id' in x&&typeof x.id==='string'&&/^\d{17,20}$/.test(x.id)).map(x=>'<@&'+x.id+'>');if(roles.length)fields.push({name:change.key==='$add'?'➕ Cargos adicionados':'➖ Cargos removidos',value:roles.slice(0,25).join('\n')+(roles.length>25?'\n…':'')});}
     }
     fields.push({name:'ID do alvo',value:e.targetId});
    }
    fields.push({name:'Registro Discord',value:e.id});
    if(nick){fields.push({name:'Membro',value:user(e.targetId)},{name:'Antes',value:typeof nick.old==='string'?escapeMarkdown(nick.old):'Sem apelido'},{name:'Depois',value:typeof nick.new==='string'?escapeMarkdown(nick.new):'Sem apelido'});}
    if(e.reason)fields.push({name:'Motivo',value:escapeMarkdown(e.reason).slice(0,900)});
    const v=logView('📋 '+action,fields).setDescription('Registro de alterações');
    if(e.action===AuditLogEvent.MemberRoleUpdate&&e.targetId){const avatar=client.users.cache.get(e.targetId)?.displayAvatarURL({size:128});if(avatar)v.setThumbnail(avatar);}
    void this.emit(g,'logs','📋 '+action,fields,v);
   }
  });
 }
 async configureGuild(g:Guild){
   await g.roles.fetch();
   await g.members.fetchMe({force:true});
   const all=await g.channels.fetch();
   const cats=all.filter(c=>c?.type===ChannelType.GuildCategory&&normalize(c.name)==='logs');
   if(cats.size!==1)throw new RuleError('É necessário exatamente uma categoria chamada Logs.');
   const category=cats.first()!;
   const mapped:Partial<Record<LogType,string>>={},issues:string[]=[];
   for(const k of LOG_TYPES){
    const matches=[...all.values()].filter((c):c is TextChannel=>c?.type===ChannelType.GuildText&&c.parentId===category.id&&logType(c.name)===k);
    if(matches.length!==1){issues.push(k+': '+(matches.length?'duplicado':'ausente'));continue;}
    const issue=destinationIssue(matches[0]);if(issue){issues.push(k+': '+issue);continue;}
    mapped[k]=matches[0].id;
   }
   if(!Object.keys(mapped).length)throw new RuleError('Nenhum canal válido:\n'+issues.join('\n').slice(0,1500)+'\nConfira as permissões do Nyvox e de @everyone.');
   if(this.store.get(g.id,'call')?.channel!==mapped.call)this.voiceSessions.clear(g.id);
   this.store.configure(g.id,[],mapped);
   return '✅ Logs configurados:\n'+Object.entries(mapped).map(([k,c])=>k+': '+channel(c)).join('\n')+(issues.length?'\nNão vinculados (ausentes, duplicados ou permissões incompatíveis): '+issues.join('\n').slice(0,900):'')+'\nPara punições e auditoria, conceda Ver registro de auditoria ao Nyvox. AutoMod depende das regras nativas do Discord.';
 }
 async linkGuild(g:Guild,raw:string,id:string){
   const k=logType(raw);if(!k)throw new RuleError('Tipo de registro inválido.');
   await g.roles.fetch();await g.members.fetchMe({force:true});
   const c=await g.channels.fetch(id,{force:true});
   if(c?.type!==ChannelType.GuildText||c.guild.id!==g.id)throw new RuleError('Escolha um canal de texto deste servidor.');
   const issue=destinationIssue(c);if(issue)throw new RuleError(issue);
   if(k==='call'&&this.store.get(g.id,k)?.channel!==c.id)this.voiceSessions.clear(g.id);
   this.store.link(g.id,k,c.id);
   return '✅ '+k+': '+channel(c.id);
 }
 status(g:string){const rows=this.store.list(g);return rows.length?rows.map(x=>x.kind+': '+channel(x.channel)).join('\n')+'\nAcesso controlado pelas permissões dos canais no Discord.':'Nenhum canal configurado.';}
 async prefix(m:Message<true>){
  const match=/^\.\s*logs?(?:\s+([\s\S]*))?$/i.exec(m.content.trim());if(!match)return false;
  const send=async(content:string)=>{await m.author.send({content,allowedMentions:noMentions}).catch(()=>{});};
  try{
   const actor=await m.guild.members.fetch({user:m.author.id,force:true});
   if(!actor.permissions.has(P.ManageGuild))throw new RuleError('Você precisa de Gerenciar servidor.');
   if(!await removeInvocation(m))throw new RuleError('Conceda Gerenciar mensagens ao Nyvox neste canal.');
   const raw=(match[1]??'status').trim(),g=m.guild;
   if(/^status$/i.test(raw)){await send(this.status(g.id));return true;}
   if(/^desativar$/i.test(raw)){this.store.disable(g.id);this.voiceSessions.clear(g.id);await send('Registros desativados.');return true;}
   const link=/^vincular\s+(\S+)\s+(?:<#(\d{17,20})>|(\d{17,20}))$/i.exec(raw);
   if(link){await send(await this.linkGuild(g,link[1],link[2]??link[3]));return true;}
   if(!/^configurar(?:\s+[\s\S]+)?$/i.test(raw))throw new RuleError('Use .logs configurar, .logs vincular tipo #canal, .logs status ou .logs desativar.');
   await send(await this.configureGuild(g));
  }catch(e){await send(e instanceof RuleError?e.message:'Não foi possível configurar os logs.');}
  return true;
 }
 async interaction(i:ChatInputCommandInteraction){
  if(i.commandName!=='logs')return false;
  try{
   if(!i.guild||!i.memberPermissions?.has(P.ManageGuild))throw new RuleError('Somente quem pode gerenciar o servidor pode configurar logs.');
   const g=i.guild,sub=i.options.getSubcommand();
   if(sub==='desativar'){this.store.disable(g.id);this.voiceSessions.clear(g.id);await i.reply({content:'Registros desativados.',flags:MessageFlags.Ephemeral});return true;}
   if(sub==='status'){await i.reply({content:this.status(g.id),flags:MessageFlags.Ephemeral,allowedMentions:noMentions});return true;}
   if(sub!=='configurar'&&sub!=='vincular')throw new RuleError('Comando inválido.');
   await i.deferReply({flags:MessageFlags.Ephemeral});
   const result=sub==='vincular'?await this.linkGuild(g,i.options.getString('tipo',true),i.options.getChannel('canal',true).id):await this.configureGuild(g);
   await i.editReply({content:result,allowedMentions:noMentions});
  }catch(e){const msg=e instanceof RuleError?e.message:'Não foi possível configurar os logs.';if(i.deferred||i.replied)await i.editReply(msg).catch(()=>{});else await i.reply({content:msg,flags:MessageFlags.Ephemeral}).catch(()=>{});}
  return true;
 }
}
