import {onClientReady} from './ready.ts';
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ModalBuilder,TextInputBuilder,TextInputStyle,MessageFlags,PermissionFlagsBits as P,GatewayIntentBits,Events,ChannelType,MessageType,escapeMarkdown} from 'discord.js';
import type {Client,Guild,Message,Interaction} from 'discord.js';
import {SocialStore,birthdayDate} from './social-store.ts';
import {RuleError} from './economy.ts';
import {endTime} from './schedule.ts';
import {embed} from './views.ts';
import {containerPayload} from './container-view.ts';
import {commandReply,removeInvocation} from './command-cleanup.ts';
import {authorizePanelPublication} from './owners.ts';
import {reviewPanel,reviewPost,reviewModal,reviewComment,reviewRating} from './reviews.ts';
const noMentions={parse:[] as []};
const cmds=/^\.(afk|rep|rankrep|rankchat|invites|aniversario|stats|feedback|staffon|lembrete)(?:\s+([\s\S]*))?$/i;
export const socialCommandName=(s:string)=>cmds.test(s.trim());
const idOf=(s:string)=>/^(?:<[@#](?:[!&])?)?(\d{17,20})>?$/.exec(s.trim())?.[1];
const safe=(s:string)=>escapeMarkdown(s).replace(/@/g,'@\u200b');
const periods:Record<string,string>={hoje:'Hoje',semana:'Semana',mes:'Mês'};
type Snapshot=Map<string,{uses:number,inviter:string|undefined}>;
export function identifyInvite(before:Snapshot,after:Snapshot){
 const changed=[...after].filter(([id,r])=>before.has(id)&&r.uses!==before.get(id)!.uses);
 if(changed.length!==1||[...before.keys()].some(id=>!after.has(id)))return undefined;
 const [id,r]=changed[0];return r.uses-before.get(id)!.uses===1?r.inviter:undefined;
}
export class Social{
 private snapshots=new Map<string,Snapshot>();
 private queues=new Map<string,Promise<void>>();
 private notices=new Map<string,number>();
 private feedbackBusy=new Set<string>();
 private reviewPublishing=new Set<string>();
 private timer:ReturnType<typeof setInterval>|undefined;
 private busy=false;
 private store:SocialStore;
 private blocked:(g:string,c:string)=>boolean;
 private audit:(id:string,g:string,u:string,action:string)=>void;
 constructor(store:SocialStore,blocked:(g:string,c:string)=>boolean,audit:(id:string,g:string,u:string,action:string)=>void=()=>{}){this.store=store;this.blocked=blocked;this.audit=audit;}
 close(){if(this.timer)clearInterval(this.timer);this.store.close();}
 restoreReviewPanel(guild:string,channel:string,message:string){if(this.store.reviewPanel(guild))return false;this.store.setReviewPanel(guild,channel,message);return true;}
 private async snapshot(g:Guild):Promise<Snapshot|undefined>{
 try{if(!g.members.me?.permissions.has(P.ManageGuild))return;const items=await g.invites.fetch();return new Map(items.map(x=>[x.code,{uses:x.uses??0,inviter:x.inviterId??undefined}]));}catch{return;}
 }
 private queue(g:Guild,fn:()=>Promise<void>){const task=(this.queues.get(g.id)??Promise.resolve()).catch(()=>{}).then(fn).catch(()=>{});this.queues.set(g.id,task);void task.finally(()=>{if(this.queues.get(g.id)===task)this.queues.delete(g.id);});}
 attach(c:Client){
 const refresh=(g:Guild)=>this.queue(g,async()=>{const s=await this.snapshot(g);if(s)this.snapshots.set(g.id,s);else this.snapshots.delete(g.id);});
 onClientReady(c,()=>{for(const g of c.guilds.cache.values())refresh(g);void this.tick(c);});
 c.on(Events.GuildCreate,refresh);
 c.on(Events.GuildDelete,g=>{this.snapshots.delete(g.id);});
 c.on(Events.InviteCreate,i=>{const g=i.guild&&c.guilds.cache.get(i.guild.id);if(g?.available)refresh(g);});
 c.on(Events.InviteDelete,i=>{const g=i.guild&&c.guilds.cache.get(i.guild.id);if(g?.available)refresh(g);});
 c.on(Events.GuildMemberAdd,m=>{if(m.user.bot)return;this.queue(m.guild,async()=>{this.store.rejoined(m.guild.id,m.id);const old=this.snapshots.get(m.guild.id),next=await this.snapshot(m.guild);if(!next){this.snapshots.delete(m.guild.id);return;}this.snapshots.set(m.guild.id,next);if(old){const inviter=identifyInvite(old,next);if(inviter)this.store.joined(m.guild.id,m.id,inviter);}});});
 c.on(Events.GuildMemberRemove,m=>{this.store.left(m.guild.id,m.id);this.store.clearAfk(m.guild.id,m.id);this.store.clearBirthday(m.guild.id,m.id);});
 this.timer=setInterval(()=>{void this.tick(c);},30000);this.timer.unref();
 }
 async observe(m:Message<true>){
 if(this.blocked(m.guildId,m.channelId)||m.author.bot||m.webhookId||m.system||m.content.startsWith('.')||![MessageType.Default,MessageType.Reply].includes(m.type))return;
 if(this.store.clearAfk(m.guildId,m.author.id)&&m.channel.isSendable())await m.channel.send({content:'👋 <@'+m.author.id+'>, seu status AFK foi removido.',allowedMentions:noMentions}).catch(()=>{});
 if(m.channel.type!==ChannelType.GuildText||!m.channel.permissionsFor(m.guild.roles.everyone)?.has(P.ViewChannel))return;
 if(m.content.trim()||m.attachments.size)this.store.countChat(m.guildId,m.author.id,m.id,m.createdTimestamp);
 const lines:string[]=[];for(const u of m.mentions.users.values()){if(u.id===m.author.id||lines.length>=3)continue;const a=this.store.afk(m.guildId,u.id),key=m.guildId+':'+m.channelId+':'+u.id;if(a&&Date.now()-(this.notices.get(key)??0)>60000){this.notices.set(key,Date.now());lines.push('💤 <@'+u.id+'> está AFK: '+safe(a.reason)+' · <t:'+Math.floor(a.created/1000)+':R>');}}
 if(lines.length&&m.channel.isSendable())await m.channel.send({content:lines.join('\n'),allowedMentions:noMentions}).catch(()=>{});
 }
 private async reviewChannel(g:Guild,id:string){
 const c=await g.channels.fetch(id).catch(()=>null),me=g.members.me;
 if(c?.type!==ChannelType.GuildText||!me||!c.permissionsFor(g.roles.everyone)?.has(P.ViewChannel)||!c.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory])||this.blocked(g.id,c.id))return;
 return c;
 }
 private async publishReview(m:Message<true>){
 const g=m.guild,u=m.author.id,notify=(content:string)=>m.author.send({content,allowedMentions:noMentions}).catch(()=>{});
 try{
 authorizePanelPublication(u,m.member?.permissions.has(P.ManageGuild)??false);
 if(!m.deletable)throw new RuleError('Conceda Gerenciar mensagens ao Nyvox para ocultar o comando.');
 const channel=await this.reviewChannel(g,m.channelId);if(!channel)throw new RuleError('Use um canal de texto público com acesso ao Nyvox.');
 if(this.reviewPublishing.has(g.id))throw new RuleError('Já existe uma publicação em andamento.');
 this.reviewPublishing.add(g.id);
 try{
 const previous=this.store.reviewPanel(g.id),payload=reviewPanel(g.name);
 const existing=previous?.channel===channel.id?await channel.messages.fetch(previous.message).catch(()=>null):null;
 if(existing?.author.id===m.client.user.id){await existing.edit(payload);this.audit(m.id,g.id,u,'Painel de avaliações atualizado');}
 else{
 const posted=await channel.send({...payload,nonce:m.id,enforceNonce:true});
 this.store.setReviewPanel(g.id,channel.id,posted.id);
 this.audit(m.id,g.id,u,'Painel de avaliações publicado');
 if(previous&&previous.channel!==channel.id){const old=await g.channels.fetch(previous.channel).catch(()=>null);if(old?.type===ChannelType.GuildText){const message=await old.messages.fetch(previous.message).catch(()=>null);if(message?.author.id===m.client.user.id)await message.delete().catch(()=>{});}}
 }
 if(!await removeInvocation(m))await notify('Painel publicado, mas não consegui apagar o comando.');
 }finally{this.reviewPublishing.delete(g.id);}
 }catch(e){await notify(e instanceof RuleError?e.message:'Não foi possível publicar o painel de avaliações.');}
 }
 async refreshReviewPanels(client:Client){
  if(!client.isReady())return 0;
  let refreshed=0;
  for(const guild of client.guilds.cache.values()){
   const cfg=this.store.reviewPanel(guild.id);if(!cfg||this.blocked(guild.id,cfg.channel))continue;
   try{
    const channel=await this.reviewChannel(guild,cfg.channel);if(!channel)continue;
    const old=await channel.messages.fetch(cfg.message).catch(error=>{if(error&&typeof error==='object'&&'code' in error&&Number(error.code)===10008)return null;throw error;});
    if(old&&old.author.id!==client.user?.id)continue;
    const payload=reviewPanel(guild.name);
    const posted=old?await old.edit({...payload,attachments:[]}):await channel.send(payload);
    this.store.rotateReviewPanel(guild.id,channel.id,posted.id);
    refreshed++;
   }catch(error){console.warn('[Auto-Recovery] Painel de avaliações indisponível: '+(error instanceof Error?error.name:'falha'));}
  }
  return refreshed;
 }
 private rank(rows:{user:string,total:number}[],unit:string){return rows.map((r,i)=> (['🥇','🥈','🥉'][i]??(i+1)+'º')+' <@'+r.user+'> — **'+r.total+' '+unit+'**').join('\n')||'Ainda não há registros.';}
 private chatPanel(g:string,period:string,u:string){const buttons=new ActionRowBuilder<ButtonBuilder>().addComponents(...Object.entries(periods).map(([key,label])=>new ButtonBuilder().setCustomId('social:chat:'+u+':'+key).setLabel(label).setStyle(period===key?ButtonStyle.Primary:ButtonStyle.Secondary)));return containerPayload([embed('📊 Ranking de mensagens',periods[period]+'\n\n'+this.rank(this.store.rankChat(g,period),'mensagens')+'\n\n-# Apenas canais públicos monitorados a partir da ativação.')],[buttons],{accent:0x8654ca});}
 async command(m:Message<true>){
 const match=cmds.exec(m.content.trim());if(!match)return false;
 const name=match[1].toLowerCase(),arg=(match[2]??'').trim(),g=m.guild,u=m.author.id;
 const send=(title:string,body:string)=>commandReply(m,containerPayload([embed(title,body)],[],{accent:0x8654ca}));
 const admin=()=>{if(!m.member?.permissions.has(P.ManageGuild))throw new RuleError('Somente quem gerencia o servidor pode configurar esta opção.');};
 try{
 switch(name){
 case 'afk':if(arg.length>200)throw new RuleError('Motivo de até 200 caracteres.');this.store.setAfk(g.id,u,arg||'Ausente');await send('💤 Modo AFK ativado','**Motivo:** '+safe(arg||'Ausente')+'\nSeu status será removido quando voltar a conversar.');break;
 case 'rep':{const target=idOf(arg),member=target?await g.members.fetch(target).catch(()=>null):null;if(!member||member.user.bot)throw new RuleError('Use .rep @membro (não bots).');const total=this.store.giveRep(g.id,u,member.id);await send('💜 Reputação concedida','<@'+u+'> concedeu +1 reputação para <@'+member.id+'>.\n**Reputação total:** '+total+'\n-# Disponível novamente em 24 horas.');break;}
 case 'rankrep':await send('🏆 Ranking de reputação',this.rank(this.store.rankRep(g.id),'REP'));break;
 case 'rankchat':{const period=arg.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()||'semana';if(!Object.hasOwn(periods,period))throw new RuleError('Use .rankchat hoje, semana ou mês.');await commandReply(m,this.chatPanel(g.id,period,u));break;}
 case 'invites':{
 const mode=arg.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const info=(title:string,body:string)=>containerPayload([embed(title,body)]);
 const unavailable=!this.snapshots.has(g.id)?'\n⚠️ Rastreamento indisponível. Confira a permissão Gerenciar servidor e o intent de membros.':'';
 if(mode==='ranking'){
 const rows=this.store.rankInvites(g.id);
 await commandReply(m,info('Ranking de convites',rows.map((r,i)=>(i+1)+'º <@'+r.user+'> — **'+r.active+' ativos** · '+r.total+' atribuídos').join('\n')||'Nenhum convite identificado.'));
 break;
 }
 if(mode==='historico'){
 const rows=this.store.inviteHistory(g.id,u);
 const body=(rows.map(r=>'<@'+r.member+'> — '+(r.active?'No servidor':'Saiu do servidor')).join('\n')||'Nenhum convite identificado.')+'\n\n-# Até 25 membros atribuídos a você. Não inclui datas anteriores nem entradas ambíguas.';
 const sent=await m.author.send(info('Histórico de convites',body)).catch(()=>null);
 await commandReply(m,info('Histórico de convites',sent?'Histórico enviado no privado.':'Não consegui enviar uma DM. Habilite mensagens privadas do servidor.'));
 break;
 }
 if(mode)throw new RuleError('Use .invites, .invites ranking ou .invites historico.');
 const r=this.store.invites(g.id,u);
 await commandReply(m,info('Seus convites','**Membros ativos:** '+r.active+'\n**Membros que saíram:** '+(r.total-r.active)+'\n**Entradas atribuídas:** '+r.total+'\n\n-# Atribuições ambíguas não são contabilizadas.\n-# .invites ranking • .invites historico'+unavailable));break;
 }
 case 'aniversario':{if(arg.toLowerCase()==='remover'){this.store.clearBirthday(g.id,u);await send('🎂 Aniversário removido','Seu cadastro foi apagado.');break;}const b=birthdayDate(arg);this.store.setBirthday(g.id,u,b.day,b.month);await send('🎂 Aniversário cadastrado','**Data:** '+String(b.day).padStart(2,'0')+'/'+String(b.month).padStart(2,'0')+'\nVocê receberá uma felicitação por DM. Use .aniversario remover para apagar.');break;}
 case 'stats':{const presence=m.client.options.intents.has(GatewayIntentBits.GuildPresences),online=presence?String(g.members.cache.filter(x=>!x.user.bot&&['online','idle','dnd'].includes(x.presence?.status??'')).size)+' (cache)':'Indisponível';await send('💜 '+safe(g.name)+' — Estatísticas','**Membros:** '+g.memberCount+'\n**Online:** '+online+'\n**Em call:** '+g.voiceStates.cache.filter(x=>Boolean(x.channelId)&&!x.member?.user.bot).size+'\n**Mensagens hoje:** '+this.store.chatToday(g.id)+'\n**Bots:** '+g.members.cache.filter(x=>x.user.bot).size+' (cache)\n**Impulsos:** '+(g.premiumSubscriptionCount??'Indisponível'));break;}
 case 'feedback':{
 if(arg.toLowerCase()==='painel'){await this.publishReview(m);break;}
 if(arg)throw new RuleError('Use .feedback para abrir o painel de avaliações.');
 const panel=this.store.reviewPanel(g.id);if(!panel||!await this.reviewChannel(g,panel.channel))throw new RuleError('O painel de avaliações ainda não está disponível.');
 await send('Avaliações da comunidade','[Abrir painel de avaliações](https://discord.com/channels/'+g.id+'/'+panel.channel+'/'+panel.message+')');break;}
 case 'staffon':{if(arg.startsWith('configurar ')){admin();const ids=arg.slice(11).trim().split(/\s+/).map(idOf);if(!ids.length||ids.length>10||ids.some(id=>!id||id===g.id||!g.roles.cache.has(id)))throw new RuleError('Use .staffon configurar @cargo (até 10).');this.store.configure(g.id,'staff',ids.join(','));await send('✅ Equipe configurada','Cargos cadastrados.');break;}
 const ids=this.store.config(g.id,'staff')?.split(',')??g.roles.cache.filter(r=>/^(staff|equipe|helper)$/i.test(r.name)).map(r=>r.id);
 if(!ids.length)throw new RuleError('A administração precisa configurar os cargos com .staffon configurar @cargo.');
 const hasPresence=m.client.options.intents.has(GatewayIntentBits.GuildPresences);const members=g.members.cache.filter(x=>!x.user.bot&&ids.some(id=>x.roles.cache.has(id)));
 const active=members.filter(x=>hasPresence?['online','idle','dnd'].includes(x.presence?.status??''):Boolean(x.voice.channelId));
 await send('🛡️ Disponibilidade da equipe',active.map(x=> (hasPresence?(({online:'🟢',idle:'🌙',dnd:'🔴'} as Record<string,string>)[x.presence?.status??'']??'⚪'):'🔊')+' <@'+x.id+'>').slice(0,25).join('\n')||'Nenhum membro disponível identificado.');break;}
 case 'lembrete':{const parts=/^(\S+)\s+([\s\S]{1,500})$/.exec(arg);if(!parts)throw new RuleError('Use .lembrete 30m sua mensagem (até 500 caracteres).');const due=endTime(parts[1]);try{await m.author.send({content:'⏰ Nyvox: suas DMs estão disponíveis para lembretes.',allowedMentions:noMentions});}catch{throw new RuleError('Ative suas mensagens privadas para receber lembretes.');}this.store.reminder(m.id,g.id,u,parts[2],due);await send('⏰ Lembrete criado','**Mensagem:** '+safe(parts[2])+'\n**Prazo:** <t:'+Math.floor(due/1000)+':R>\nVocê receberá uma DM.');break;}
 }
 }catch(e){await send('Não foi possível concluir',e instanceof RuleError?e.message:'Tente novamente em instantes.').catch(()=>{});}
 return true;
 }
 async interaction(i:Interaction){
 if(!(i.isButton()||i.isModalSubmit())||!i.customId.startsWith('social:'))return false;
 try{
 const [,kind,user,value,panelId]=i.customId.split(':');
 if(!i.inCachedGuild()||i.user.bot)throw new RuleError('Use o painel no servidor.');
 if(kind==='chat'&&i.isButton()&&Object.hasOwn(periods,value)){
 if(i.user.id!==user)throw new RuleError('Este painel pertence a outro membro.');
 await i.update(this.chatPanel(i.guildId,value,user));return true;}
 if(kind==='review'&&i.isButton()){
 const panel=this.store.reviewPanel(i.guildId);
 if(!panel||panel.channel!==i.channelId||panel.message!==i.message.id||i.message.author.id!==i.client.user.id||this.blocked(i.guildId,i.channelId))throw new RuleError('Abra o painel de avaliações atual.');
 if(!this.store.feedbackReady(i.guildId,i.user.id))throw new RuleError('Você já enviou uma avaliação nas últimas 24 horas.');
 await i.showModal(reviewModal(i.user.id,reviewRating(user),panel.message));return true;
 }
 if(kind==='reviewform'&&i.isModalSubmit()){
 if(i.user.id!==user)throw new RuleError('Este formulário pertence a outro membro.');
 const panel=this.store.reviewPanel(i.guildId);
 if(!panel||!i.channelId||!this.store.reviewPanelValid(i.guildId,i.channelId,panelId))throw new RuleError('Abra o painel de avaliações atual.');
 const key=i.guildId+':'+user;
 if(this.feedbackBusy.has(key))throw new RuleError('Avaliação em processamento.');this.feedbackBusy.add(key);
 try{
 if(!this.store.feedbackReady(i.guildId,user))throw new RuleError('Você já enviou uma avaliação nas últimas 24 horas.');
 const rating=reviewRating(value),comment=reviewComment(i.fields.getTextInputValue('comment'));
 await i.deferReply({flags:MessageFlags.Ephemeral});
 const c=await this.reviewChannel(i.guild,panel.channel);if(!c)throw new RuleError('Canal de avaliações indisponível.');
 if(!this.store.reviewPanelValid(i.guildId,panel.channel,panelId))throw new RuleError('Abra o painel de avaliações atual.');
 const member=i.member;
 const post=reviewPost(i.guild.name,user,member.displayName,member.displayAvatarURL(),rating,comment);
 await c.send({...post,nonce:i.id,enforceNonce:true});
 this.store.feedbackMark(i.guildId,user);
 await i.editReply('Sua avaliação foi publicada. Obrigado pela participação!');
 }finally{this.feedbackBusy.delete(key);}
 return true;
 }
 throw new RuleError('Opção indisponível. Abra o painel atual.');
 }catch(e){const content=e instanceof RuleError?e.message:'Não foi possível concluir.';if(i.deferred)await i.editReply(content).catch(()=>{});else if(!i.replied)await i.reply({content,flags:MessageFlags.Ephemeral}).catch(()=>{});}
 return true;
 }
 private async tick(c:Client){
 if(this.busy||!c.isReady())return;this.busy=true;
 try{
 for(const r of this.store.due()){try{const g=c.guilds.cache.get(r.guild);if(!g)throw Error();const member=await g.members.fetch(r.user);await member.send({content:'⏰ **Lembrete Nyvox**\n'+safe(r.body),allowedMentions:noMentions});this.store.finish(r.id);}catch{if(r.attempts>=2)this.store.finish(r.id);else this.store.retry(r.id);}}
 for(const b of this.store.birthdays()){try{const g=c.guilds.cache.get(b.guild);if(!g)continue;const member=await g.members.fetch(b.user);await member.send({content:'🎂 Feliz aniversário! A comunidade '+safe(g.name)+' deseja um ótimo dia para você.',allowedMentions:noMentions});}catch{}finally{this.store.birthdayDone(b.guild,b.user);}}
 this.store.prune();for(const [k,v] of this.notices)if(Date.now()-v>60000)this.notices.delete(k);
 }catch{console.warn('Nyvox Social: processamento indisponível.');}finally{this.busy=false;}
 }
}
