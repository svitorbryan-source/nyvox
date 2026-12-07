import {containerPayload} from './container-view.ts';
import {DatabaseSync} from 'node:sqlite';
import {ChannelType,EmbedBuilder,PermissionFlagsBits as P,escapeMarkdown} from 'discord.js';
import type {GuildMember,Message,TextChannel,Role} from 'discord.js';
import {RuleError} from './economy.ts';
import {ownerFor} from './owners.ts';
import {removeInvocation} from './command-cleanup.ts';
import {authorizeAction,resolveRole,type ModerationStore} from './moderation.ts';
import {safeMessageText} from './message-logs.ts';
import type {StaffLogs} from './staff-logs.ts';
const noMentions={parse:[] as []};
const snow=/^\d{17,20}$/;
const memberId=(v:string)=>/^<@!?(\d{17,20})>$/.exec(v)?.[1]??(snow.test(v)?v:undefined);
const channelId=(v:string)=>/^<#(\d{17,20})>$/.exec(v)?.[1]??(snow.test(v)?v:undefined);
const safe=(s:string)=>escapeMarkdown(safeMessageText(s)).slice(0,950);
export function extraParse(content:string){
 const m=/^\.\s*(unban|clear|slowmode|lock|unlock|hide|unhide|nick|removercargo|avatar|userinfo|warnings|warns|renamecanal|topic|announce)(?:\s+([\s\S]*))?$/i.exec(content.trim());
 if(!m)return null;const raw=(m[2]??'').trim();return {action:m[1].toLowerCase(),raw};
}
type Saved={guild:string;channel:string;kind:string;state:number};
export class ChannelModStore{
 private db:DatabaseSync;
 constructor(path:string){this.db=new DatabaseSync(path);this.db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS nyvox_channel_mod(guild TEXT NOT NULL,channel TEXT NOT NULL,kind TEXT NOT NULL,state INTEGER NOT NULL,PRIMARY KEY(guild,channel,kind));");}
 close(){this.db.close();}
 get(g:string,c:string,k:string){return this.db.prepare('SELECT * FROM nyvox_channel_mod WHERE guild=? AND channel=? AND kind=?').get(g,c,k) as Saved|undefined;}
 save(g:string,c:string,k:string,state:number){this.db.prepare('INSERT INTO nyvox_channel_mod VALUES(?,?,?,?)').run(g,c,k,state);}
 remove(g:string,c:string,k:string){this.db.prepare('DELETE FROM nyvox_channel_mod WHERE guild=? AND channel=? AND kind=?').run(g,c,k);}
}
export function channelNotice(action:string){
 const messages:Record<string,string>={lock:'🔒 **Canal bloqueado.**',unlock:'🔓 **Canal desbloqueado.**',hide:'🙈 **Canal ocultado.**',unhide:'👁️ **Visibilidade do canal restaurada.**'};
 return messages[action]??'✅ Canal atualizado.';
}
export function boundedInt(value:string,min:number,max:number){if(!/^\d{1,5}$/.test(value)||Number(value)<min||Number(value)>max)throw new RuleError('Informe um número de '+min+' a '+max+'.');return Number(value);}
function actorAbove(a:GuildMember,t:GuildMember,me:GuildMember){
 if(t.id===a.id||t.id===a.guild.ownerId||t.id===me.id||ownerFor(t.id)||t.user.bot)throw new RuleError('Este membro está protegido.');
 if(a.id!==a.guild.ownerId&&a.roles.highest.comparePositionTo(t.roles.highest)<=0)throw new RuleError('Seu cargo precisa estar acima do membro.');
 if(!t.manageable)throw new RuleError('O cargo do Nyvox precisa estar acima do membro.');
}
const busy=new Set<string>();
export async function extraModeration(m:Message<true>,store:ChannelModStore,mod:ModerationStore,logs:StaffLogs,blocked:(g:string,c:string)=>boolean){
 const parsed=extraParse(m.content);if(!parsed)return false;
 let key:string|undefined;
 try{
  const g=m.guild,a=await g.members.fetch({user:m.author.id,force:true}),me=await g.members.fetchMe({force:true}),c=m.channel;
  if(c.type!==ChannelType.GuildText||blocked(g.id,c.id)||logs.store.list(g.id).some(x=>x.channel===c.id))throw new RuleError('Use um canal de texto comum.');
  const {action,raw}=parsed;
  const reply=(content:string)=>c.send({content,allowedMentions:noMentions});
  const requirePerm=(p:bigint,ch?:TextChannel)=>{if(!(ch?ch.permissionsFor(a):a.permissions)?.has(p)||!(ch?ch.permissionsFor(me):me.permissions)?.has(p))throw new RuleError('Você e o Nyvox precisam da permissão necessária.');};
  const audit='Nyvox • '+action+' • '+a.id;
  const [first='',...rest]=raw.split(/\s+/),tail=rest.join(' ');
  if(raw.length>1800||/[\x00-\x08\x0b-\x1f\x7f]/.test(raw))throw new RuleError('Texto inválido.');
  const k=g.id+':extra';if(busy.has(k))throw new RuleError('Já existe uma ação de moderação em andamento.');busy.add(k);key=k;
  if(!['avatar','userinfo'].includes(action)&&!await removeInvocation(m))throw new RuleError('Conceda Gerenciar mensagens ao Nyvox.');
  const emit=(title:string,fields:ReadonlyArray<{name:string;value:string}>,punish=false)=>logs.emit(g,punish?'punicoes':'logs',title,[{name:'Responsável',value:'<@'+a.id+'>'},...fields]);
  if(action==='unban'){
   requirePerm(P.BanMembers);if(!snow.test(first))throw new RuleError('Use .unban ID [motivo].');await g.bans.fetch(first);await g.bans.remove(first,audit+' • '+safe(tail||'Não informado').slice(0,350));await emit('⚖️ Desbanimento',[{name:'Membro',value:'<@'+first+'>'},{name:'Motivo',value:safe(tail||'Não informado')}],true);await reply('🔓 <@'+first+'> foi desbanido — **Motivo:** '+safe(tail||'Não informado'));return true;
  }
  if(['nick','removercargo','avatar','userinfo','warnings','warns'].includes(action)){
   const id=memberId(first)||(!first&&['avatar','userinfo'].includes(action)?a.id:undefined);if(!id)throw new RuleError('Informe a menção ou ID de um membro.');const t=await g.members.fetch({user:id,force:true});
   if(action==='avatar'||action==='userinfo'){const e=new EmbedBuilder().setColor(0x8b5cf6).setTitle(t.displayName).setThumbnail(t.displayAvatarURL({size:128})).setDescription('<@'+t.id+'>').setFooter({text:'Nyvox • Perfil'});if(action==='avatar')e.setImage(t.displayAvatarURL({size:512}));else e.addFields({name:'ID',value:t.id},{name:'Conta criada em',value:'<t:'+Math.floor(t.user.createdTimestamp/1000)+':D>'},{name:'Entrada no servidor',value:t.joinedTimestamp?'<t:'+Math.floor(t.joinedTimestamp/1000)+':D>':'Não disponível'});await c.send({...containerPayload([e]),allowedMentions:noMentions});return true;}
   if(action==='warnings'||action==='warns'){if(!a.permissions.has(P.ModerateMembers))throw new RuleError('Você precisa de Moderar membros.');const count=mod.warnings(g.id,t.id);await reply('📋 <@'+t.id+'> possui **'+count+'** '+(count===1?'advertência registrada.':'advertências registradas.'));return true;}
   actorAbove(a,t,me);
   if(action==='nick'){requirePerm(P.ManageNicknames);if(!tail||tail.length>32)throw new RuleError('Use .nick @membro novo_nome (até 32 caracteres).');const old=t.displayName;await t.setNickname(tail==='reset'?null:tail,audit);await emit('Apelido alterado',[{name:'Membro',value:'<@'+t.id+'>'},{name:'Antes',value:safe(old)},{name:'Depois',value:safe(tail==='reset'?t.user.username:tail)}]);await reply(tail==='reset'?'📝 Apelido de <@'+t.id+'> restaurado.':'📝 Apelido de <@'+t.id+'> alterado para **'+safe(tail)+'**.');}
   else{requirePerm(P.ManageRoles);if(!tail)throw new RuleError('Use .removercargo @membro @cargo.');const role=resolveRole(tail,[...(await g.roles.fetch()).values()]);authorizeAction('up',a,t,me,role,true);await t.roles.remove(role,audit);await emit('Cargo removido',[{name:'Membro',value:'<@'+t.id+'>'},{name:'Cargo removido',value:'<@&'+role.id+'>'}]);await reply('⬇️ <@'+t.id+'> perdeu o cargo <@&'+role.id+'>.');}
   return true;
  }
  if(action==='clear'){
   requirePerm(P.ManageMessages,c);const target=memberId(first),n=boundedInt(target?tail:first,1,50);if(!target&&rest.length)throw new RuleError('Use .clear quantidade ou .clear @membro quantidade.');
   const candidates=await c.messages.fetch({limit:Math.min(100,n*2)});
   const messages=candidates.filter(v=>!v.pinned&&!v.author.bot&&!v.system&&v.id!==m.id&&(!target||v.author.id===target)&&v.createdTimestamp>Date.now()-14*86400000&&!ownerFor(v.author.id)&&v.author.id!==g.ownerId).filter(v=>v.member&&(a.id===g.ownerId||a.roles.highest.comparePositionTo(v.member.roles.highest)>0||v.author.id===a.id));
   const chosen=[...messages.values()].slice(0,n);const deleted=chosen.length?await c.bulkDelete(chosen,true):null;await emit('Limpeza de mensagens',[{name:'Canal',value:'<#'+c.id+'>'},{name:'Quantidade',value:String(deleted?.size??0)}]);const count=deleted?.size??0;await reply(count===0?'🧹 Nenhuma mensagem elegível para remoção.':'🧹 **'+count+'** '+(count===1?'mensagem apagada.':'mensagens apagadas.'));return true;
  }
  if(action==='announce'){if(!a.permissions.has(P.ManageGuild))throw new RuleError('Você precisa de Gerenciar servidor.');if(!raw||raw.length>1500)throw new RuleError('Use .announce texto (até 1500 caracteres).');await c.send({...containerPayload([new EmbedBuilder().setTitle('📢 Comunicado').setDescription(raw)]),allowedMentions:noMentions});await emit('Comunicado publicado',[{name:'Canal',value:'<#'+c.id+'>'}]);return true;}
  const explicit=['renamecanal','topic'].includes(action),cid=explicit?channelId(first):c.id;
  if(!cid)throw new RuleError('Informe o canal por menção ou ID.');
  const ch=cid===c.id?c:await g.channels.fetch(cid,{force:true});
  if(ch?.type!==ChannelType.GuildText||blocked(g.id,ch.id)||logs.store.list(g.id).some(x=>x.channel===ch.id))throw new RuleError('Canal protegido ou incompatível.');
  requirePerm(P.ManageChannels,ch);
  if(action==='slowmode'){const n=boundedInt(raw,0,21600);await ch.setRateLimitPerUser(n,audit);await reply(n===0?'⏱️ **Modo lento desativado.**':'⏱️ **Modo lento ativado:** '+n+' '+(n===1?'segundo.':'segundos.'));await emit('Modo lento alterado',[{name:'Canal',value:'<#'+ch.id+'>'},{name:'Intervalo',value:n+'s'}]);return true;}
  if(explicit){if(!tail||tail.length>(action==='topic'?1024:100))throw new RuleError('Informe o novo texto.');if(action==='topic')await ch.setTopic(tail,audit);else await ch.setName(tail,audit);await emit(action==='topic'?'Tópico alterado':'Canal renomeado',[{name:'Canal',value:'<#'+ch.id+'>'}]);await reply(action==='topic'?'📝 Tópico de <#'+ch.id+'> atualizado.':'📝 Canal renomeado para <#'+ch.id+'>.');return true;}
  if(raw)throw new RuleError('Execute o comando no canal que deseja alterar, sem argumentos.');
  // Change only @everyone, and restore its exact prior tri-state; never force public access.
  if(!a.permissions.has(P.Administrator))throw new RuleError('Somente administradores podem bloquear ou ocultar canais.');
  requirePerm(P.ManageRoles,ch);
  const hide=action==='hide'||action==='unhide',kind=hide?'view':'send',flag=hide?P.ViewChannel:P.SendMessages,property=hide?'ViewChannel':'SendMessages',on=action==='hide'||action==='lock';
  const ow=ch.permissionOverwrites.cache.get(g.id),old=ow?.allow.has(flag)?1:ow?.deny.has(flag)?-1:0;
  if(on){if(store.get(g.id,ch.id,kind))throw new RuleError('Esta restrição já foi aplicada pelo Nyvox.');if(old===-1)throw new RuleError('O canal já possui essa restrição.');store.save(g.id,ch.id,kind,old);try{await ch.permissionOverwrites.edit(g.roles.everyone,{[property]:false},{reason:audit});}catch(e){store.remove(g.id,ch.id,kind);throw e;}}
  else{const saved=store.get(g.id,ch.id,kind);if(!saved)throw new RuleError('Não há restrição aplicada pelo Nyvox para restaurar.');if(old!==-1)throw new RuleError('A permissão foi alterada externamente. Revise no Discord.');await ch.permissionOverwrites.edit(g.roles.everyone,{[property]:saved.state===0?null:saved.state===1},{reason:audit});store.remove(g.id,ch.id,kind);}
  await emit(action==='lock'?'Canal bloqueado':action==='unlock'?'Canal desbloqueado':action==='hide'?'Canal ocultado':'Visibilidade do canal restaurada',[{name:'Canal',value:'<#'+ch.id+'>'},{name:'Permissão',value:property}]);await reply(channelNotice(action));
 }catch(e){if(m.channel.isSendable())await m.channel.send({content:e instanceof RuleError?'⚠️ '+e.message:'❌ Não foi possível concluir a ação.',allowedMentions:noMentions}).catch(()=>{});}finally{if(key)busy.delete(key);}
 return true;
}
