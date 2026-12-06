import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelType,ContainerBuilder,MessageFlags,ModalBuilder,TextInputBuilder,TextInputStyle,PermissionFlagsBits as P,escapeMarkdown} from 'discord.js';
import type {Client,ButtonInteraction,ModalSubmitInteraction,Message,TextChannel} from 'discord.js';
import {EventRequests} from './event-requests-store.ts';
import type {EventRequest} from './event-requests-store.ts';
import type {CommunityStore} from './community-store.ts';
import type {Economy} from './economy.ts';
import {RuleError} from './economy.ts';
import {authorizePanelPublication} from './owners.ts';
import {panelText,panelSeparator,PANEL_COLOR} from './panel-style.ts';
import {removeInvocation} from './command-cleanup.ts';
const prefix='nyvox:eventreq:',noMentions={parse:[] as []};
const btn=(id:string,label:string,style=ButtonStyle.Secondary)=>new ButtonBuilder().setCustomId(prefix+id).setLabel(label).setStyle(style);
const row=(...b:ButtonBuilder[])=>new ActionRowBuilder<ButtonBuilder>().addComponents(b);
const label=(r:EventRequest)=>({pending:'Em análise',approved:'Aprovado',rejected:'Recusado',closed:'Encerrado'}[r.status]);
const esc=escapeMarkdown;
export function eventRequestButtons(){return row(btn('open','Solicitar evento',ButtonStyle.Primary),btn('mine','Minhas solicitações'));}
export function requestModal(u:string){const modal=new ModalBuilder().setTitle('Solicitar evento ou sorteio').setCustomId(prefix+'submit:'+u);for(const [id,title,max,required,long] of [['title','Nome do evento',70,true,false],['body','Como vai funcionar?',900,true,true],['prize','Qual será o prêmio?',150,true,false],['notes','Observações (opcional)',400,false,true]] as const){modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId(id).setLabel(title).setMaxLength(max).setRequired(required).setStyle(long?TextInputStyle.Paragraph:TextInputStyle.Short)));}return modal;}
export function reviewCard(r:EventRequest){
 const c=new ContainerBuilder().setAccentColor(PANEL_COLOR).addTextDisplayComponents(panelText('## ✦ Solicitação de evento\n**'+esc(r.title)+'**\nSolicitante: <@'+r.actor+'> • '+label(r))).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('**Proposta**\n'+esc(r.body)+'\n\n**Premiação proposta**\n'+esc(r.prize)+(r.notes?'\n\n**Observações**\n'+esc(r.notes):''))).addSeparatorComponents(panelSeparator());
 if(r.status==='pending')c.addActionRowComponents(row(btn('approve:'+r.id,'Aprovar',ButtonStyle.Success),btn('reject:'+r.id,'Recusar',ButtonStyle.Danger)));
 else c.addTextDisplayComponents(panelText('**Decisão:** '+label(r)+(r.reviewer?' • <@'+r.reviewer+'>':'')));
 c.addTextDisplayComponents(panelText('-# Vexora • Análise de eventos • '+r.id));
 return {components:[c],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
export function publicEvent(r:EventRequest,n:number){
 const c=new ContainerBuilder().setAccentColor(PANEL_COLOR).addTextDisplayComponents(panelText('-# VEXORA / EVENTOS DA COMUNIDADE\n## '+esc(r.title)+'\n**'+(r.status==='closed'?'Inscrições encerradas':'Inscrições abertas')+'** • Proposto por <@'+r.actor+'>')).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText(esc(r.body))).addTextDisplayComponents(panelText('**Prêmio anunciado**\n'+esc(r.prize)+'\n\n**Inscritos:** '+n+'\n-# Organização, resultado e entrega do prêmio sob responsabilidade da equipe. Participação gratuita.')).addSeparatorComponents(panelSeparator());
 if(r.status==='approved')c.addActionRowComponents(row(btn('join:'+r.id,'Participar · '+n,ButtonStyle.Primary),btn('rules:'+r.id,'Ver regras'),btn('end:'+r.id,'Encerrar')));
 return {components:[c],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
export function requestDM(r:EventRequest,stage:'sent'|'decision'){
 const text=stage==='sent'?'## Solicitação enviada\nSua proposta **'+esc(r.title)+'** foi enviada para a equipe da Vexora e está sendo analisada. Você receberá uma nova mensagem com a decisão.':r.status==='rejected'?'## Solicitação recusada\nSua proposta **'+esc(r.title)+'** foi recusada pelos donos da Vexora. Você poderá enviar outra proposta com mais detalhes.':'## Solicitação aprovada\nSua proposta **'+esc(r.title)+'** foi aprovada pelos donos da Vexora. '+(r.public_message&&r.public_channel?'[Ver evento](https://discord.com/channels/'+r.guild+'/'+r.public_channel+'/'+r.public_message+')':'A publicação será feita no canal de eventos.');
 return {content:text+'\n-# Vexora • Nyvox • '+r.id,allowedMentions:noMentions};
}
export function privateReview(c:TextChannel){return c.permissionsFor(c.guild.roles.everyone)?.has(P.ViewChannel)===false;}
type Blocked=(g:string,c:string)=>boolean;
async function channel(client:Client,g:string,id:string,blocked:Blocked,priv=false){const c=await client.channels.fetch(id).catch(()=>null);if(c?.type!==ChannelType.GuildText||c.guildId!==g||blocked(g,id)||priv&&!privateReview(c))return null;const me=c.guild.members.me??await c.guild.members.fetchMe().catch(()=>null);return me&&c.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory])?c:null;}
const jobs=new Map<string,Promise<void>>();
function deliver(client:Client,store:EventRequests,g:string,id:string,blocked:Blocked){
 const prev=jobs.get(id);if(prev)return prev;
 const task=(async()=>{
  let r=store.get(g,id);if(!r)return;
  if(r.status==='pending'&&!r.review_message){
   const c=await channel(client,g,r.review_channel,blocked,true);if(!c)return;
   const m=await c.send({...reviewCard(r),nonce:r.id,enforceNonce:true});store.reviewPosted(g,id,m.id);r=store.get(g,id)!;
  }
  if(r.review_message&&r.sent_dm===0){
   let ok=false;try{const u=await client.users.fetch(r.actor);await u.send(requestDM(r,'sent'));ok=true;}catch{}store.dm(g,id,'sent',ok);r=store.get(g,id)!;
  }
  if(r.status==='approved'&&!r.public_message&&r.public_channel){
   const c=await channel(client,g,r.public_channel,blocked);
   if(c&&c.permissionsFor(c.guild.roles.everyone)?.has(P.ViewChannel)){
    try{const m=await c.send({...publicEvent(r,store.count(id)),nonce:r.id+'-pub',enforceNonce:true});store.publicPosted(g,id,m.id);r=store.get(g,id)!;}catch{console.warn('Nyvox: publicação de evento aprovada pendente.');}
   }
  }
  if(r.status!=='pending'&&r.decision_dm===0){
   let ok=false;try{const u=await client.users.fetch(r.actor);await u.send(requestDM(r,'decision'));ok=true;}catch{}store.dm(g,id,'decision',ok);
  }
 })().catch(()=>{console.warn('Nyvox: entrega de solicitação pendente; nova tentativa na agenda.');});
 jobs.set(id,task);void task.finally(()=>{if(jobs.get(id)===task)jobs.delete(id);});return task;
}
let ticking=false;
export async function tickRequests(client:Client,store:EventRequests,blocked:Blocked){if(ticking||!client.isReady())return;ticking=true;try{for(const r of store.work())await deliver(client,store,r.guild,r.id,blocked);}catch{console.warn('Nyvox: fila de eventos indisponível.');}finally{ticking=false;}}
export async function eventReviewCommand(m:Message<true>,store:EventRequests,community:CommunityStore,db:Economy,blocked:Blocked){
 if(!/^\.\s*eventos\s+analise(?:\s|$)/i.test(m.content))return false;
 const notify=(content:string)=>m.author.send({content,allowedMentions:noMentions}).catch(()=>{});
 try{
  authorizePanelPublication(m.author.id,m.member?.permissions.has(P.ManageGuild)??false);
  const match=/^\.\s*eventos\s+analise\s+<#(\d{17,20})>\s*$/i.exec(m.content);
  if(!match)throw new RuleError('Use .eventos analise #eventos-pendentes.');
  const c=await channel(m.client,m.guildId,match[1],blocked,true);
  if(!c)throw new RuleError('Escolha um canal de texto privado da equipe. Negue Ver canal para @everyone e permita acesso ao Nyvox e aos donos.');
  if(['eventos','showcase','sugestoes'].some(k=>community.panel(m.guildId,k as 'eventos'|'showcase'|'sugestoes')?.channel===c.id))throw new RuleError('Use um canal separado dos painéis públicos.');
  store.configure(m.guildId,c.id);db.audit(m.id,m.guildId,m.author.id,'Canal de análise de eventos configurado');await removeInvocation(m);await notify('Análise de eventos configurada em <#'+c.id+'>.');
 }catch(e){await notify(e instanceof RuleError?e.message:'Não foi possível configurar a análise.');}
 return true;
}
const edits=new Map<string,Promise<void>>();
function refreshPublic(client:Client,store:EventRequests,g:string,id:string,blocked:Blocked){
 const task=(edits.get(id)??Promise.resolve()).catch(()=>{}).then(async()=>{const r=store.get(g,id);if(!r?.public_channel||!r.public_message)return;const c=await channel(client,g,r.public_channel,blocked);if(!c)return;const m=await c.messages.fetch(r.public_message);if(m.author.id===client.user?.id){const latest=store.get(g,id)!;await m.edit(publicEvent(latest,store.count(id)));}}).catch(()=>{console.warn('Nyvox: painel de evento não atualizado.');});edits.set(id,task);void task.finally(()=>{if(edits.get(id)===task)edits.delete(id);});return task;
}
export async function eventRequestInteraction(i:ButtonInteraction|ModalSubmitInteraction,store:EventRequests,community:CommunityStore,db:Economy,blocked:Blocked){
 if(i.isButton()&&i.customId==='nyvox:community:active'){
  const g=i.guildId,p=g?community.panel(g,'eventos'):undefined;if(!g||!p||p.channel!==i.channelId||p.message!==i.message.id||i.message.author.id!==i.client.user.id||blocked(g,p.channel))return false;
  const entries=[...community.active(g).filter(r=>r.channel===p.channel).map(r=>({title:r.title,channel:r.channel,message:r.message})),...store.active(g).filter(r=>r.public_channel===p.channel).map(r=>({title:r.title,channel:r.public_channel,message:r.public_message}))];
  await i.reply({content:entries.length?entries.map(r=>'**'+esc(r.title)+'** — https://discord.com/channels/'+g+'/'+r.channel+'/'+r.message).join('\n'):'Nenhum evento ativo no momento.',flags:MessageFlags.Ephemeral,allowedMentions:noMentions}).catch(()=>{});return true;
 }
 if(!i.customId.startsWith(prefix))return false;
 const reply=async(content:string)=>{if(i.deferred||i.replied)await i.editReply({content,components:[],allowedMentions:noMentions});else await i.reply({content,flags:MessageFlags.Ephemeral,allowedMentions:noMentions});};
 try{
  if(!i.guild||!i.guildId||!i.channelId||i.user.bot||blocked(i.guildId,i.channelId))throw new RuleError('Use um canal válido.');
  const g=i.guildId,u=i.user.id,cid=i.channelId,[action,id,...extra]=i.customId.slice(prefix.length).split(':');if(extra.length)throw new RuleError('Ação inválida.');
  if(i.isButton()&&i.message.author.id!==i.client.user.id)throw new RuleError('Painel inválido.');
  if(i.isButton()&&action==='open'&&!id){if(!community.panel(g,'eventos')||!store.review(g))throw new RuleError('A equipe ainda precisa configurar o canal de análise.');await i.showModal(requestModal(u));return true;}
  if(i.isButton()&&action==='mine'&&!id){const list=store.mine(g,u);await reply(list.length?list.map(r=>'**'+esc(r.title)+'** — '+label(r)+(r.decision_dm===-1?' (DM indisponível)':'')).join('\n'):'Você ainda não tem solicitações.');return true;}
  if(i.isModalSubmit()&&action==='submit'&&id===u){
   await i.deferReply({flags:MessageFlags.Ephemeral});
   const dest=store.review(g);if(!dest||!await channel(i.client,g,dest,blocked,true)||!community.panel(g,'eventos'))throw new RuleError('A análise de eventos está indisponível. Avise a equipe.');
   const r=store.submit(g,u,i.fields.getTextInputValue('title'),i.fields.getTextInputValue('body'),i.fields.getTextInputValue('prize'),i.fields.getTextInputValue('notes'));
   await deliver(i.client,store,g,r.id,blocked);const latest=store.get(g,r.id)!;
   await reply(latest.review_message?'Sua solicitação foi enviada à equipe e está sendo analisada. '+(latest.sent_dm===1?'Confira sua DM.':'Não consegui enviar a DM. Acompanhe em Minhas solicitações.'):'Sua solicitação foi registrada; o envio ao canal privado está pendente. Acompanhe em Minhas solicitações.');return true;
  }
  if(!i.isButton()||!id||!/^[a-f0-9]{16}$/.test(id))throw new RuleError('Ação inválida.');
  const r=store.get(g,id);if(!r)throw new RuleError('Solicitação não encontrada.');
  if(action==='approve'||action==='reject'){
   authorizePanelPublication(u,i.memberPermissions?.has(P.ManageGuild)??false);
   if(cid!==r.review_channel||i.message.id!==r.review_message||store.review(g)!==cid||!await channel(i.client,g,cid,blocked,true))throw new RuleError('Use o registro original no canal privado de análise.');
   await i.deferReply({flags:MessageFlags.Ephemeral});
   const pub=community.panel(g,'eventos');if(action==='approve'){const destination=pub?await channel(i.client,g,pub.channel,blocked):null;if(!destination||!destination.permissionsFor(destination.guild.roles.everyone)?.has(P.ViewChannel))throw new RuleError('O canal de eventos precisa estar disponível aos membros.');}
   const result=store.decide(g,id,u,action==='approve'?'approved':'rejected',action==='approve'?pub!.channel:null);
   db.audit(i.id,g,u,'Solicitação de evento '+result.status+' '+id);
   await i.message.edit(reviewCard(result)).catch(()=>{});
   await deliver(i.client,store,g,id,blocked);const latest=store.get(g,id)!;
   await reply('Decisão registrada. '+(latest.decision_dm===1?'Membro notificado por DM.':'DM indisponível; decisão disponível em Minhas solicitações.')+(latest.status==='approved'&&!latest.public_message?' Publicação pendente.':''));return true;
  }
  if(cid!==r.public_channel||i.message.id!==r.public_message)throw new RuleError('Abra o anúncio original.');
  if(action==='rules'){await reply('Participação gratuita. Respeite as regras da Vexora. A equipe é responsável pela organização e entrega do prêmio. Não envie senhas, tokens nem dinheiro para participar.');return true;}
  if(action==='join'){await i.deferReply({flags:MessageFlags.Ephemeral});const joined=store.join(g,id,u);await reply(joined?'Inscrição confirmada.':'Inscrição removida.');await refreshPublic(i.client,store,g,id,blocked);return true;}
  if(action==='end'){authorizePanelPublication(u,i.memberPermissions?.has(P.ManageGuild)??false);await i.deferReply({flags:MessageFlags.Ephemeral});store.end(g,id);db.audit(i.id,g,u,'Evento comunitário encerrado '+id);await refreshPublic(i.client,store,g,id,blocked);await reply('Inscrições encerradas. A equipe organiza o resultado e a entrega.');return true;}
  throw new RuleError('Ação inválida.');
 }catch(e){await reply(e instanceof RuleError?e.message:'Não foi possível concluir a ação.').catch(()=>{});}
 return true;
}
