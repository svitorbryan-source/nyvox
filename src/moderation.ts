import {containerPayload} from './container-view.ts';
import {TextDisplayBuilder} from 'discord.js';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {PermissionFlagsBits as P,escapeMarkdown,ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,MessageFlags} from 'discord.js';
import type {Message,GuildMember,Role,ButtonInteraction} from 'discord.js';
import {RuleError} from './economy.ts';
import {ownerFor} from './owners.ts';
import {removeInvocation} from './command-cleanup.ts';
import type {StaffLogs} from './staff-logs.ts';

export type Action='up'|'ban'|'kick'|'warn'|'fakeban'|'mute'|'unmute';
type Case={id:string;guild:string;actor:string;target:string;action:Action;reason:string;role:string;created:number;status:'pending'|'success'|'failed'};
const perms={up:P.ManageRoles,ban:P.BanMembers,kick:P.KickMembers,warn:P.ModerateMembers,fakeban:P.ModerateMembers,mute:P.ModerateMembers,unmute:P.ModerateMembers};
const names={up:'Cargo atribuído',ban:'Membro banido',kick:'Membro expulso',warn:'Advertência registrada',fakeban:'Simulação de banimento',mute:'Membro silenciado',unmute:'Silenciamento removido'};
const snow=/^\d{17,20}$/;
export function parseModeration(content:string){
 const m=/^\.\s*(up|ban|kick|warn|fakeban|mute|unmute|timeout|untimeout)(?:\s+([\s\S]*))?$/i.exec(content.trim());if(!m)return null;
 const name=m[1].toLowerCase(),action=(name==='timeout'?'mute':name==='untimeout'?'unmute':name) as Action;
 const args=/^(?:<@!?(\d{17,20})>|(\d{17,20}))(?:\s+([\s\S]*))?$/.exec((m[2]??'').trim());
 if(!args)throw new RuleError('Use .'+action+' @membro '+(action==='up'?'@cargo, ID ou nome do cargo':action==='mute'?'10m [motivo]':'[motivo]')+'.');
 const rest=(args[3]??'').trim();
 if(action==='up'&&!rest)throw new RuleError('Informe o cargo por menção, ID ou nome exato.');
 if(rest.length>400||/[\x00-\x1f\x7f]/.test(rest))throw new RuleError('Use um texto de até 400 caracteres, em uma linha.');
 if(/\b(?:mfa\.[\w-]{20,}|sk-[\w-]{20,}|gsk_[\w-]{20,}|[\w-]{24,}\.[\w-]{6,}\.[\w-]{20,})\b/i.test(rest))throw new RuleError('Não inclua credenciais no comando.');
 return {action,target:args[1]??args[2],rest};
}
export function parseMuteDuration(raw:string){
 const m=/^(\d+)([smhd])?(?:\s+([\s\S]*))?$/i.exec(raw.trim());
 if(!m)throw new RuleError('Use .mute @membro 10m [motivo]. Duração: 1s a 28d (sem unidade = minutos).');
 const unit=(m[2]??'m').toLowerCase(),ms=Number(m[1])*({s:1000,m:60000,h:3600000,d:86400000}[unit]??0);
 if(!Number.isSafeInteger(ms)||ms<1000||ms>28*86400000)throw new RuleError('Duração entre 1 segundo e 28 dias.');
 return {ms,label:String(Number(m[1]))+unit,reason:m[3]?.trim()||'Não informado'};
}
const ROLE_NOT_FOUND='Cargo não encontrado ou nome duplicado. Use o ID ou a menção.';
export function resolveRole(raw:string,roles:readonly Role[]){
 const id=/^<@&(\d{17,20})>$/.exec(raw)?.[1]??(snow.test(raw)?raw:undefined);
 const hits=roles.filter(r=>id?r.id===id:r.name.toLocaleLowerCase('pt-BR')===raw.toLocaleLowerCase('pt-BR'));
 if(hits.length!==1)throw new RuleError(ROLE_NOT_FOUND);
 return hits[0];
}
export function authorizeAction(action:Action,actor:GuildMember,target:GuildMember,me:GuildMember,role?:Role,remove=false){
 const guild=actor.guild;
 if(actor.id===target.id||target.id===guild.ownerId||target.id===me.id||ownerFor(target.id))throw new RuleError('Este membro está protegido.');
 if(target.user.bot&&action!=='up')throw new RuleError('Não aplique este comando a bots.');
 if(!actor.permissions.has(perms[action]))throw new RuleError('Você não tem a permissão necessária para esta ação.');
 if(actor.id!==guild.ownerId&&actor.roles.highest.comparePositionTo(target.roles.highest)<=0)throw new RuleError('Seu cargo deve estar acima do membro.');
 if(action==='up'){
  if(!me.permissions.has(P.ManageRoles)||!target.manageable)throw new RuleError('Nyvox precisa de Gerenciar cargos e hierarquia superior.');
  if(!role||role.id===guild.id||role.managed||!role.editable||me.roles.highest.comparePositionTo(role)<=0)throw new RuleError('Cargo não gerenciável pelo Nyvox.');
  if(actor.id!==guild.ownerId&&actor.roles.highest.comparePositionTo(role)<=0)throw new RuleError('Você não pode atribuir um cargo igual ou superior ao seu.');
  if(!actor.permissions.has(role.permissions))throw new RuleError('Você não pode conceder permissões que não possui.');
  if(role.permissions.has(P.Administrator)||role.permissions.any([P.ManageGuild,P.ManageRoles,P.ManageChannels,P.ManageWebhooks,P.BanMembers,P.KickMembers,P.ModerateMembers])){if(actor.id!==guild.ownerId&&!actor.permissions.has(P.Administrator))throw new RuleError('Somente o proprietário ou membros com a permissão Administrador podem atribuir cargos administrativos.');}
  if(remove?!target.roles.cache.has(role.id):target.roles.cache.has(role.id))throw new RuleError(remove?'O membro não possui esse cargo.':'O membro já possui esse cargo.');
 }
 if(action==='ban'&&(!me.permissions.has(P.BanMembers)||!target.bannable))throw new RuleError('Nyvox não pode banir esse membro.');
 if(action==='kick'&&(!me.permissions.has(P.KickMembers)||!target.kickable))throw new RuleError('Nyvox não pode expulsar esse membro.');
 if((action==='mute'||action==='unmute')&&(!me.permissions.has(P.ModerateMembers)||!target.moderatable))throw new RuleError('Nyvox não pode alterar o timeout deste membro. Confira a hierarquia e Moderar membros.');
}
export class ModerationStore{
 private db:DatabaseSync;
 constructor(path:string){this.db=new DatabaseSync(path);this.db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS nyvox_mod_cases(id TEXT PRIMARY KEY,guild TEXT NOT NULL,actor TEXT NOT NULL,target TEXT NOT NULL,action TEXT NOT NULL,reason TEXT NOT NULL,role TEXT NOT NULL,created INTEGER NOT NULL,status TEXT NOT NULL); CREATE INDEX IF NOT EXISTS nyvox_mod_target ON nyvox_mod_cases(guild,target,action,status); CREATE TABLE IF NOT EXISTS nyvox_quick_punishment(guild TEXT NOT NULL,actor TEXT NOT NULL,PRIMARY KEY(guild,actor));");}
 close(){this.db.close();}
 quick(g:string,a:string){return Boolean(this.db.prepare('SELECT 1 FROM nyvox_quick_punishment WHERE guild=? AND actor=?').get(g,a));}
 toggleQuick(g:string,a:string){this.db.exec('BEGIN IMMEDIATE');try{const enabled=!this.quick(g,a);if(enabled)this.db.prepare('INSERT INTO nyvox_quick_punishment VALUES(?,?)').run(g,a);else this.db.prepare('DELETE FROM nyvox_quick_punishment WHERE guild=? AND actor=?').run(g,a);this.db.exec('COMMIT');return enabled;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 create(g:string,actor:string,target:string,action:Action,reason:string,role='',now=Date.now()){const id=randomBytes(8).toString('hex');this.db.prepare("INSERT INTO nyvox_mod_cases VALUES (?,?,?,?,?,?,?,?,'pending')").run(id,g,actor,target,action,reason,role,now);return id;}
 finish(g:string,id:string,ok:boolean){this.db.prepare("UPDATE nyvox_mod_cases SET status=? WHERE guild=? AND id=? AND status='pending'").run(ok?'success':'failed',g,id);}
 get(g:string,id:string){return this.db.prepare('SELECT * FROM nyvox_mod_cases WHERE guild=? AND id=?').get(g,id) as Case|undefined;}
 warnings(g:string,u:string){return Number(this.db.prepare("SELECT COUNT(*) AS n FROM nyvox_mod_cases WHERE guild=? AND target=? AND action='warn' AND status='success'").get(g,u)?.n??0);}
}
export function moderationNotice(action:Action,id:string,reason:string,duration?:string,roleId?:string){
 const who='<@'+id+'>';
 const why=escapeMarkdown(reason).replace(/@/g,'@\u200b');
 const labels={ban:'🔨 '+who+' tomou ban',kick:'🚪 '+who+' tomou kick',warn:'⚠️ '+who+' tomou warn',mute:'🔇 '+who+' tomou mute'+(duration?' por **'+duration+'**':''),unmute:'🔊 '+who+' teve o mute removido',fakeban:'🎭 Simulação: '+who+' não foi banido',up:'⬆️ '+who+' recebeu o cargo <@&'+roleId+'>'};
 return labels[action]+(action==='up'?'.':' — **Motivo:** '+why);
}
const busy=new Set<string>(),noMentions={parse:[] as []};
export function moderationError(e:unknown){
 if(e instanceof RuleError)return '⚠️ '+e.message;
 const code=e&&typeof e==='object'&&'code' in e?Number(e.code):0;
 if(code===50013)return '⚠️ O Discord recusou por falta de permissões. Confira as permissões do Nyvox e a posição dos cargos.';
 if(code===50001)return '⚠️ O Nyvox não tem acesso ao canal ou membro necessário.';
 if(code===10007)return '⚠️ Membro não encontrado neste servidor.';
 if(code===10011)return '⚠️ Cargo não encontrado neste servidor.';
 return '❌ Não foi possível concluir o comando. Consulte .modstatus para verificar as permissões.';
}
async function moderationResponse(m:Message<true>,text:string){
 if(m.channel.isSendable()){try{await m.channel.send({content:text,allowedMentions:noMentions});return;}catch{}}
 await m.author.send({content:text,allowedMentions:noMentions}).catch(()=>{});
}
export async function moderationStatus(m:Message<true>){
 if(!/^\.modstatus(?:\s|$)/i.test(m.content.trim()))return false;
 try{
  const actor=await m.guild.members.fetch({user:m.author.id,force:true});
  if(!ownerFor(actor.id)&&!actor.permissions.any([P.ManageRoles,P.BanMembers,P.KickMembers,P.ModerateMembers,P.ManageMessages]))throw new RuleError('Diagnóstico exclusivo da equipe de moderação.');
  const me=await m.guild.members.fetchMe({force:true});
  const args=/^\.modstatus(?:\s+(?:<@!?(\d{17,20})>|(\d{17,20})))?$/i.exec(m.content.trim());
  if(!args)throw new RuleError('Use .modstatus ou .modstatus @membro.');
  const mark=(b:boolean)=>b?'OK':'FALTANDO';
  const rows=[['Gerenciar cargos (.up)',P.ManageRoles],['Banir membros (.ban)',P.BanMembers],['Expulsar membros (.kick)',P.KickMembers],['Moderar membros (.warn/.mute)',P.ModerateMembers]] as const;
  const lines=['**Diagnóstico de moderação**',...rows.map(([label,p])=>label+': você '+mark(actor.permissions.has(p))+' | Nyvox '+mark(me.permissions.has(p)))];
  const c=m.channel.permissionsFor(me);
  lines.push('Canal — enviar mensagens: '+mark(Boolean(c?.has(m.channel.isThread()?P.SendMessagesInThreads:P.SendMessages)))+' | apagar comandos: '+mark(Boolean(c?.has(P.ManageMessages))));
  const id=args[1]??args[2];
  if(id){const target=await m.guild.members.fetch({user:id,force:true});lines.push('**Membro selecionado**');for(const action of ['up','ban','kick','warn','mute'] as const){if(action==='up'){lines.push('.up: '+(target.manageable&&me.permissions.has(P.ManageRoles)?'hierarquia do bot permite; o cargo escolhido também será validado':'hierarquia ou permissão insuficiente'));continue;}try{authorizeAction(action,actor,target,me);lines.push('.'+action+': permitido pelas verificações atuais');}catch(e){lines.push('.'+action+': '+(e instanceof RuleError?e.message:'não foi possível verificar'));}}}
  await moderationResponse(m,lines.join('\n'));
 }catch(e){await moderationResponse(m,moderationError(e));}
 return true;
}
const banPrefix='nyvox:ban:';
type PendingBan={guild:string;channel:string;message:string;actor:string;target:string;reason:string;expires:number;timer:ReturnType<typeof setTimeout>};
const pendingBans=new Map<string,PendingBan>();
export function banConfirmation(id:string,actor:string,target:string,reason:string){
 return {...containerPayload([new EmbedBuilder().setTitle('⚠️ Confirmação de banimento').setDescription('Tem certeza que deseja banir essa pessoa?').addFields({name:'Membro',value:'<@'+target+'>'},{name:'Motivo',value:escapeMarkdown(reason).replace(/@/g,'@\u200b')},{name:'Solicitado por',value:'<@'+actor+'>'}).setFooter({text:'Você tem 60 segundos para confirmar.'})],[new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(banPrefix+'confirm:'+id).setLabel('Confirmar').setEmoji('✔️').setStyle(ButtonStyle.Danger),new ButtonBuilder().setCustomId(banPrefix+'cancel:'+id).setLabel('Cancelar').setEmoji('✖️').setStyle(ButtonStyle.Secondary))],{accent:0xed4245}),allowedMentions:noMentions};
}
function banResult(content:string){return {components:[new TextDisplayBuilder().setContent(content)],allowedMentions:noMentions};}
async function requestBan(m:Message<true>,actor:GuildMember,target:GuildMember,reason:string){
 if(!m.channel.isSendable())throw new RuleError('Canal incompatível.');
 if(pendingBans.size>=200||[...pendingBans.values()].some(p=>p.guild===m.guildId&&(p.target===target.id||p.actor===actor.id)))throw new RuleError('Já existe um banimento aguardando confirmação. Confirme ou cancele primeiro.');
 const id=randomBytes(16).toString('hex');
 const sent=await m.channel.send(banConfirmation(id,actor.id,target.id,reason));
 const expires=Date.now()+60000;
 const timer=setTimeout(()=>{if(!pendingBans.delete(id))return;void sent.edit(banResult('⌛ Confirmação expirada. Nenhum banimento aplicado.')).catch(()=>{});},60000);timer.unref();
 pendingBans.set(id,{guild:m.guildId,channel:m.channelId,message:sent.id,actor:actor.id,target:target.id,reason,expires,timer});
}
export async function banInteraction(i:ButtonInteraction,store:ModerationStore,logs:StaffLogs){
 if(!i.customId.startsWith(banPrefix))return false;
 const reply=async(content:string)=>{await i.reply({content,flags:MessageFlags.Ephemeral,allowedMentions:noMentions}).catch(()=>{});};
 const parts=/^nyvox:ban:(confirm|cancel):([0-9a-f]{32})$/.exec(i.customId),p=parts&&pendingBans.get(parts[2]);
 if(!parts||!p||!i.guild||p.guild!==i.guild.id||p.channel!==i.channelId||p.message!==i.message.id||i.message.author.id!==i.client.user.id||p.expires<=Date.now()){await reply('⚠️ Confirmação inválida ou expirada.');return true;}
 if(i.user.id!==p.actor){await reply('⚠️ Somente quem executou o comando pode confirmar ou cancelar.');return true;}
 const key=p.guild+':'+p.target;
 if(parts[1]==='confirm'&&busy.has(key)){await reply('⚠️ Há uma ação em andamento para esse membro.');return true;}
 pendingBans.delete(parts[2]);clearTimeout(p.timer);
 if(parts[1]==='cancel'){await i.update(banResult('❌ Banimento cancelado.')).catch(()=>{});return true;}
 busy.add(key);
 let applied=false;
 try{
  await i.deferUpdate();
  const guild=i.guild,actor=await guild.members.fetch({user:p.actor,force:true}),target=await guild.members.fetch({user:p.target,force:true}).catch(()=>null),me=await guild.members.fetchMe({force:true});
  if(!target)throw new RuleError('Membro não encontrado neste servidor.');
  authorizeAction('ban',actor,target,me);
  const id=store.create(guild.id,actor.id,target.id,'ban',p.reason);
  try{await target.ban({reason:'Nyvox mod #'+id+' por '+actor.id+': '+p.reason,deleteMessageSeconds:0});applied=true;store.finish(guild.id,id,true);}
  catch(e){if(!applied)store.finish(guild.id,id,false);throw e;}
  const fields=[{name:'Membro',value:'<@'+target.id+'>'},{name:'Responsável',value:'<@'+actor.id+'>'},{name:'Motivo',value:escapeMarkdown(p.reason)},{name:'Caso',value:id}];
  const {logView}=await import('./staff-logs.ts');
  await logs.emit(guild,'punicoes',names.ban,fields,logView(names.ban,fields).setDescription('Registro de moderação').setThumbnail(target.displayAvatarURL({size:128})));
  await i.editReply({...banResult(moderationNotice('ban',target.id,p.reason)),allowedMentions:{parse:[],users:[target.id]}});
 }catch(e){const content=applied?'✅ Banimento aplicado. Não foi possível atualizar todos os registros.':e instanceof RuleError?'⚠️ '+e.message:'❌ Não foi possível confirmar o banimento.';if(i.deferred||i.replied)await i.editReply(banResult(content)).catch(()=>{});else await reply(content);}
 finally{busy.delete(key);}
 return true;
}
export async function quickPunishmentCommand(m:Message<true>,store:ModerationStore){
 if(!/^\.\s*punicaorapida(?:\s|$)/i.test(m.content))return false;
 if(!m.channel.isSendable())return true;
 try{
  const a=await m.guild.members.fetch({user:m.author.id,force:true});
  if(!a.permissions.has(P.BanMembers))throw new RuleError('Você precisa da permissão Banir membros.');
  if(!/^\.\s*punicaorapida\s*$/i.test(m.content))throw new RuleError('Use .punicaorapida sem argumentos.');
  if(!await removeInvocation(m))throw new RuleError('Conceda Gerenciar mensagens ao Nyvox.');
  const enabled=store.toggleQuick(m.guildId,a.id);
  await m.channel.send({content:enabled?'✅ **Punição rápida ativada.**\nOs seus banimentos não solicitarão confirmação.':'❌ **Punição rápida desativada.**\nOs seus banimentos voltarão a solicitar confirmação.',allowedMentions:noMentions});
 }catch(e){await m.channel.send({content:e instanceof RuleError?'⚠️ '+e.message:'❌ Não foi possível alterar a punição rápida.',allowedMentions:noMentions}).catch(()=>{});}
 return true;
}
export async function moderationCommand(m:Message<true>,store:ModerationStore,logs:StaffLogs){
 if(!/^\.\s*(up|ban|kick|warn|fakeban|mute|unmute|timeout|untimeout)(?:\s|$)/i.test(m.content))return false;
 const fail=(text:string)=>moderationResponse(m,text);
 let key:string|undefined,caseId:string|undefined;
 try{
  const name=/^\.\s*(up|ban|kick|warn|fakeban|mute|unmute|timeout|untimeout)/i.exec(m.content)![1].toLowerCase(),action=(name==='timeout'?'mute':name==='untimeout'?'unmute':name) as Action;
  const actor=await m.guild.members.fetch({user:m.author.id,force:true});
  if(!actor.permissions.has(perms[action]))throw new RuleError('Você não tem a permissão necessária para .'+action+'. Consulte .modstatus.');
  if(!m.channel.isSendable())throw new RuleError('Canal incompatível.');
  const channel=m.channel;
  if(!await removeInvocation(m))throw new RuleError('Conceda Gerenciar mensagens ao Nyvox neste canal. Nenhuma ação foi aplicada. Consulte .modstatus.');
  const p=parseModeration(m.content);if(!p)return true;
  key=m.guildId+':'+p.target;if(busy.has(key)){key=undefined;throw new RuleError('Já existe uma ação em andamento para este membro.');}busy.add(key);
  const target=await m.guild.members.fetch({user:p.target,force:true}).catch(()=>null);if(!target)throw new RuleError('Membro não encontrado neste servidor.');
  const me=await m.guild.members.fetchMe({force:true});
  const role=p.action==='up'?resolveRole(p.rest,[...(await m.guild.roles.fetch()).values()]):undefined;
  authorizeAction(p.action,actor,target,me,role);
  const duration=p.action==='mute'?parseMuteDuration(p.rest):undefined;
  if(p.action==='unmute'&&!(target.communicationDisabledUntilTimestamp&&target.communicationDisabledUntilTimestamp>Date.now()))throw new RuleError('Este membro não está silenciado.');
  const reason=duration?.reason??(p.action==='up'?'Atribuição de cargo':p.rest||'Não informado');
  if(p.action==='ban'&&!store.quick(m.guildId,actor.id)){await requestBan(m,actor,target,reason);return true;}
  caseId=store.create(m.guildId,actor.id,target.id,p.action,duration?duration.label+' — '+reason:reason,role?.id??'');
  const auditReason='Nyvox mod #'+caseId+' por '+actor.id+': '+reason;
  try{
   if(p.action==='up')await target.roles.add(role!,auditReason);
   if(p.action==='ban')await target.ban({reason:auditReason,deleteMessageSeconds:0});
   if(p.action==='kick')await target.kick(auditReason);
   if(p.action==='mute')await target.timeout(duration!.ms,auditReason);
   if(p.action==='unmute')await target.timeout(null,auditReason);
   store.finish(m.guildId,caseId,true);
  }catch(e){store.finish(m.guildId,caseId,false);throw e;}
  const fields=[{name:'Membro',value:'<@'+target.id+'>'},{name:'Responsável',value:'<@'+actor.id+'>'},{name:'Motivo',value:escapeMarkdown(reason)},{name:'Caso',value:caseId}];
  if(duration)fields.push({name:'Duração',value:duration.label});
  if(role)fields.push({name:'Cargo',value:'<@&'+role.id+'>'});
  if(p.action==='warn')fields.push({name:'Advertências registradas',value:String(store.warnings(m.guildId,target.id))});
  if(p.action==='fakeban')fields.push({name:'Status',value:'Simulação — nenhum banimento aplicado.'});
  const {logView}=await import('./staff-logs.ts');
  const view=logView(names[p.action],fields).setDescription('Registro de moderação').setThumbnail(target.displayAvatarURL({size:128}));
  await channel.send({content:moderationNotice(p.action,target.id,reason,duration?.label,role?.id),allowedMentions:{parse:[],users:[target.id]}}).catch(()=>fail('A ação foi registrada, mas não consegui publicar a confirmação. Caso '+caseId+'.'));
  await logs.emit(m.guild,p.action==='up'||p.action==='fakeban'?'logs':'punicoes',names[p.action],fields,view).catch(()=>{console.warn('Nyvox: falha no registro de moderação.');});
 }catch(e){await fail(moderationError(e));}
 finally{if(key)busy.delete(key);}
 return true;
}
