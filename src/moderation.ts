import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {PermissionFlagsBits as P,escapeMarkdown} from 'discord.js';
import type {Message,GuildMember,Role} from 'discord.js';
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
 constructor(path:string){this.db=new DatabaseSync(path);this.db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS nyvox_mod_cases(id TEXT PRIMARY KEY,guild TEXT NOT NULL,actor TEXT NOT NULL,target TEXT NOT NULL,action TEXT NOT NULL,reason TEXT NOT NULL,role TEXT NOT NULL,created INTEGER NOT NULL,status TEXT NOT NULL); CREATE INDEX IF NOT EXISTS nyvox_mod_target ON nyvox_mod_cases(guild,target,action,status);");}
 close(){this.db.close();}
 create(g:string,actor:string,target:string,action:Action,reason:string,role='',now=Date.now()){const id=randomBytes(8).toString('hex');this.db.prepare("INSERT INTO nyvox_mod_cases VALUES (?,?,?,?,?,?,?,?,'pending')").run(id,g,actor,target,action,reason,role,now);return id;}
 finish(g:string,id:string,ok:boolean){this.db.prepare("UPDATE nyvox_mod_cases SET status=? WHERE guild=? AND id=? AND status='pending'").run(ok?'success':'failed',g,id);}
 get(g:string,id:string){return this.db.prepare('SELECT * FROM nyvox_mod_cases WHERE guild=? AND id=?').get(g,id) as Case|undefined;}
 warnings(g:string,u:string){return Number(this.db.prepare("SELECT COUNT(*) AS n FROM nyvox_mod_cases WHERE guild=? AND target=? AND action='warn' AND status='success'").get(g,u)?.n??0);}
}
export function moderationNotice(action:Action,id:string,reason:string,duration?:string,roleId?:string){
 const who='<@'+id+'>';
 const why=escapeMarkdown(reason).replace(/@/g,'@\u200b');
 const labels={ban:'🔨 '+who+' foi banido',kick:'🚪 '+who+' foi expulso',warn:'⚠️ '+who+' recebeu uma advertência',mute:'🔇 '+who+' foi silenciado'+(duration?' por **'+duration+'**':''),unmute:'🔊 '+who+' foi dessilenciado',fakeban:'🎭 Simulação: '+who+' não foi banido',up:'⬆️ '+who+' recebeu o cargo <@&'+roleId+'>'};
 return labels[action]+(action==='up'?'.':' — **Motivo:** '+why);
}
const busy=new Set<string>(),noMentions={parse:[] as []};
export async function moderationCommand(m:Message<true>,store:ModerationStore,logs:StaffLogs){
 if(!/^\.\s*(up|ban|kick|warn|fakeban|mute|unmute|timeout|untimeout)(?:\s|$)/i.test(m.content))return false;
 const fail=async(text:string)=>{if(m.channel.isSendable())await m.channel.send({content:text,allowedMentions:noMentions}).catch(()=>{});};
 let key:string|undefined,caseId:string|undefined;
 try{
  const name=/^\.\s*(up|ban|kick|warn|fakeban|mute|unmute|timeout|untimeout)/i.exec(m.content)![1].toLowerCase(),action=(name==='timeout'?'mute':name==='untimeout'?'unmute':name) as Action;
  const actor=await m.guild.members.fetch({user:m.author.id,force:true});
  if(!actor.permissions.has(perms[action]))throw new RuleError('Você não tem a permissão necessária.');
  if(!m.channel.isSendable())throw new RuleError('Canal incompatível.');
  const channel=m.channel;
  if(!await removeInvocation(m))throw new RuleError('Conceda Gerenciar mensagens ao Nyvox neste canal. Nenhuma ação foi aplicada.');
  const p=parseModeration(m.content);if(!p)return true;
  key=m.guildId+':'+p.target;if(busy.has(key)){key=undefined;throw new RuleError('Já existe uma ação em andamento para este membro.');}busy.add(key);
  const target=await m.guild.members.fetch({user:p.target,force:true}).catch(()=>null);if(!target)throw new RuleError('Membro não encontrado neste servidor.');
  const me=await m.guild.members.fetchMe({force:true});
  const role=p.action==='up'?resolveRole(p.rest,[...(await m.guild.roles.fetch()).values()]):undefined;
  authorizeAction(p.action,actor,target,me,role);
  const duration=p.action==='mute'?parseMuteDuration(p.rest):undefined;
  if(p.action==='unmute'&&!(target.communicationDisabledUntilTimestamp&&target.communicationDisabledUntilTimestamp>Date.now()))throw new RuleError('Este membro não está silenciado.');
  const reason=duration?.reason??(p.action==='up'?'Atribuição de cargo':p.rest||'Não informado');
  caseId=store.create(m.guildId,actor.id,target.id,p.action,duration?duration.label+' — '+reason:reason,role?.id??'');
  const auditReason='Nyvox mod #'+caseId+' por '+actor.id+': '+reason;
  try{
   if(p.action==='up')await target.roles.add(role!,auditReason);
   if(p.action==='ban')await target.ban({reason:auditReason,deleteMessageSeconds:0});
   if(p.action==='kick')await target.kick(auditReason);
   if(p.action==='mute')await target.timeout(duration!.ms,auditReason);
   if(p.action==='unmute')await target.timeout(null,auditReason);
   store.finish(m.guildId,caseId,true);
  }catch{store.finish(m.guildId,caseId,false);throw new RuleError('O Discord não confirmou a ação. Confira as permissões e a hierarquia.');}
  const fields=[{name:'Membro',value:'<@'+target.id+'>'},{name:'Responsável',value:'<@'+actor.id+'>'},{name:'Motivo',value:escapeMarkdown(reason)},{name:'Caso',value:caseId}];
  if(duration)fields.push({name:'Duração',value:duration.label});
  if(role)fields.push({name:'Cargo',value:'<@&'+role.id+'>'});
  if(p.action==='warn')fields.push({name:'Advertências registradas',value:String(store.warnings(m.guildId,target.id))});
  if(p.action==='fakeban')fields.push({name:'Status',value:'Simulação — nenhum banimento aplicado.'});
  const {logView}=await import('./staff-logs.ts');
  const view=logView(names[p.action],fields).setDescription('Registro de moderação').setThumbnail(target.displayAvatarURL({size:128}));
  await logs.emit(m.guild,p.action==='up'||p.action==='fakeban'?'logs':'punicoes',names[p.action],fields,view);
  await channel.send({content:moderationNotice(p.action,target.id,reason,duration?.label,role?.id),allowedMentions:{parse:[],users:[target.id]}}).catch(()=>fail('A ação foi registrada, mas não consegui publicar a confirmação. Caso '+caseId+'.'));
 }catch(e){await fail(e instanceof RuleError?e.message:'Não foi possível concluir o comando.');}
 finally{if(key)busy.delete(key);}
 return true;
}
