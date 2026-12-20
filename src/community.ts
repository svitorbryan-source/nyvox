import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelType,ContainerBuilder,MediaGalleryBuilder,MediaGalleryItemBuilder,MessageFlags,ModalBuilder,TextInputBuilder,TextInputStyle,PermissionFlagsBits as P,escapeMarkdown} from 'discord.js';
import type {Client,Message,ButtonInteraction,ModalSubmitInteraction} from 'discord.js';
import {panelHeader,panelText,panelSeparator,PANEL_COLOR} from './panel-style.ts';
import {mkdirSync,readdirSync,unlinkSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {authorizePanelPublication} from './owners.ts';
import {RuleError} from './economy.ts';
import type {Economy} from './economy.ts';
import {removeInvocation} from './command-cleanup.ts';
import {eventRequestButtons} from './event-requests.ts';
import {CommunityStore,cleanText,projectCategory,projectURL,SHOWCASE_CATEGORIES,KINDS,parseSchedule,dueSlot,scheduleLabel} from './community-store.ts';
import type {Kind,Post,Cadence} from './community-store.ts';

const prefix='nyvox:community:';
const noMentions={parse:[] as []};
const button=(id:string,label:string,style=ButtonStyle.Secondary)=>new ButtonBuilder().setCustomId(prefix+id).setLabel(label).setStyle(style);
const row=(...buttons:ButtonBuilder[])=>new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
const titles={showcase:'Nyvox Showcase',sugestoes:'Nyvox Sugestões',eventos:'Nyvox Eventos'};
const descriptions={
 showcase:'**Seu trabalho merece ser visto.**\nUm espaço para criadores, desenvolvedores e designers da Vexora.',
 sugestoes:'**O futuro da Vexora também depende de você.**\nCompartilhe ideias e ajude a definir nossas próximas melhorias.',
 eventos:'**Crie experiências. Reúna a comunidade.**\nParticipe de desafios ou proponha seu próprio evento.'
};
export function communityPanel(kind:Kind,allowBanner=true){
 const {container,files}=panelHeader(kind,titles[kind],undefined,allowBanner);
 container.addTextDisplayComponents(panelText(descriptions[kind])).addSeparatorComponents(panelSeparator());
 if(kind==='showcase')container.addTextDisplayComponents(panelText('### ✦ Explore e compartilhe\n**01 ·** Divulgue seu projeto original ou autorizado.\n**02 ·** Escolha uma categoria e adicione descrição, link e imagem.\n**03 ·** Descubra criações e apoie outros membros.')).addActionRowComponents(row(button('open:showcase','Divulgar projeto',ButtonStyle.Primary),button('browse:showcase','Ver publicações'))).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('-# Sem spam, golpes ou conteúdo impróprio. Links são enviados pelos membros; verifique antes de acessar.'));
 if(kind==='sugestoes')container.addTextDisplayComponents(panelText('### ✦ Da ideia à decisão\n**01 ·** Envie uma sugestão objetiva.\n**02 ·** A comunidade vota a favor ou contra.\n**03 ·** Os donos analisam a proposta e registram a decisão.')).addActionRowComponents(row(button('open:sugestoes','Enviar sugestão',ButtonStyle.Primary),button('browse:sugestoes','Ver sugestões'))).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('-# Um voto por membro. Sem ofensas, flood, dados pessoais ou propostas repetidas.'));
 if(kind==='eventos')container.addTextDisplayComponents(panelText('### ✦ Eventos da comunidade\n**Solicite** um evento ou sorteio, descreva sua ideia e o prêmio.\n**Acompanhe** a análise dos donos e receba a decisão por DM.\n**Participe** dos eventos aprovados e dos quizzes automáticos.')).addActionRowComponents(eventRequestButtons()).addActionRowComponents(row(button('active','Eventos ativos',ButtonStyle.Secondary),button('agenda','Consultar agenda'))).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('-# Participação gratuita. Sem spam, automação ou abuso de recompensas.'));
 container.addTextDisplayComponents(panelText('-# 🎄 VEXORA / NYVOX • Edição de Natal ❄️'));
 return {components:[container],files,flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
function field(id:string,label:string,max:number,required=true,long=false,placeholder?:string){
 const f=new TextInputBuilder().setCustomId(id).setLabel(label).setMaxLength(max).setRequired(required).setStyle(long?TextInputStyle.Paragraph:TextInputStyle.Short);if(placeholder)f.setPlaceholder(placeholder);
 return new ActionRowBuilder<TextInputBuilder>().addComponents(f);
}
export function communityModal(kind:'showcase'|'sugestoes',actor:string,panel:string){
 const modal=new ModalBuilder().setCustomId(prefix+'submit:'+kind+':'+actor+':'+panel).setTitle(kind==='showcase'?'Divulgar projeto':'Enviar sugestão')
 .addComponents(field('title',kind==='showcase'?'Nome do projeto':'Título da sugestão',70),field('body','Descrição',900,true,true));
 if(kind==='showcase')modal.addComponents(field('category','Categoria',25,true,false,SHOWCASE_CATEGORIES.join(', ')),field('url','Link HTTPS (opcional)',500,false),field('image','Link de anexo do Discord (opcional)',500,false));
 return modal;
}
export function communityPost(p:Post,count:{up:number;down:number;total:number},now=Date.now()){
 const c=new ContainerBuilder().setAccentColor(0xb91c1c);
 const text=escapeMarkdown(p.title),body=escapeMarkdown(p.body);
 const open=p.status==='open'&&(p.kind!=='eventos'||p.expires>now);
 c.addTextDisplayComponents(panelText('-# 🎄 VEXORA / '+(p.kind==='showcase'?'SHOWCASE':p.kind==='sugestoes'?'SUGESTÕES':'EVENTOS')+'\n## '+text));
 if(p.kind==='eventos'){
  const answers=JSON.parse(p.options) as string[];
  c.addTextDisplayComponents(panelText(body+'\n\n'+answers.map((v,n)=>String.fromCharCode(65+n)+'. '+escapeMarkdown(v)).join('\n')+'\n\n**Recompensa:** '+p.reward+' moedas virtuais\n**Participantes:** '+count.total+'\n**Encerra:** <t:'+Math.floor(p.expires/1000)+':R>'));
  if(open)c.addActionRowComponents(row(button('join:'+p.id,'Participar',ButtonStyle.Primary)));
  else c.addTextDisplayComponents(panelText('**Evento encerrado.**\nResposta: '+escapeMarkdown(answers[p.answer]??'—')));
 }else if(p.status==='removed'){
  c.addTextDisplayComponents(panelText('Publicação removida pela equipe.'));
 }else{
  c.addTextDisplayComponents(panelText(body)).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('**Autor** <@'+p.actor+'>'+(p.kind==='showcase'?'  •  **'+escapeMarkdown(p.category)+'**':'')+'\n-# Publicado <t:'+Math.floor(p.created/1000)+':R>'));
  if(p.kind==='showcase'){
   if(p.image)c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(p.image).setDescription('Imagem do projeto')));
   c.addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('**Apoio da comunidade** · '+count.up+' curtida'+(count.up===1?'':'s')));
   if(open){
    const buttons=[button('up:'+p.id,'Curtir · '+count.up,ButtonStyle.Primary)];
    if(p.url)buttons.push(new ButtonBuilder().setLabel('Visitar projeto').setStyle(ButtonStyle.Link).setURL(p.url));
    buttons.push(button('remove:'+p.id,'Remover',ButtonStyle.Secondary));
    c.addActionRowComponents(row(...buttons));
   }
  }else{
   const total=count.up+count.down,pct=total?Math.round(count.up/total*100):0;
   const blocks=total?Math.round(pct/10):0;const bar='█'.repeat(blocks)+'░'.repeat(10-blocks);c.addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('**'+(p.status==='approved'?'✓ Aprovada':p.status==='rejected'?'✕ Rejeitada':'◷ Em votação')+'**\n'+bar+'  '+(total?pct+'% de apoio':'Sem votos')+'\n**A favor:** '+count.up+'  •  **Contra:** '+count.down+'\n-# '+total+' voto'+(total===1?'':'s')));
   if(open)c.addActionRowComponents(row(button('up:'+p.id,'A favor · '+count.up,ButtonStyle.Success),button('down:'+p.id,'Contra · '+count.down,ButtonStyle.Danger))).addActionRowComponents(row(button('approve:'+p.id,'Aprovar',ButtonStyle.Secondary),button('reject:'+p.id,'Rejeitar',ButtonStyle.Secondary)));
  }
 }
 c.addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('-# Vexora • '+titles[p.kind]));
 return {components:[c],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
export function communityCommandKind(content:string){const m=/^\.\s*(showcase|sugestoes|eventos)(?:\s|$)/i.exec(content);return m?.[1].toLowerCase() as Kind|undefined;}
const configuring=new Set<string>();
async function persistCommunityBanner(kind:Kind,attachment:{url:string;contentType:string|null}){
 const response=await fetch(attachment.url,{signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw new RuleError('Não foi possível baixar o banner anexado.');
 const mime=(response.headers.get('content-type')||attachment.contentType||'').split(';')[0].trim().toLowerCase();
 const ext=mime==='image/png'?'png':mime==='image/jpeg'?'jpg':mime==='image/webp'?'webp':mime==='image/gif'?'gif':null;
 if(!ext)throw new RuleError('Use um banner PNG, JPG, WEBP ou GIF.');
 const bytes=Buffer.from(await response.arrayBuffer());
 if(!bytes.length||bytes.length>10*1024*1024)throw new RuleError('O banner deve ter até 10 MB.');
 const dir=join(process.cwd(),'data','community-banners');
 mkdirSync(dir,{recursive:true});
 for(const name of readdirSync(dir))if(name.startsWith(kind+'.'))unlinkSync(join(dir,name));
 writeFileSync(join(dir,kind+'.'+ext),bytes);
}
export async function communityCommand(m:Message<true>,store:CommunityStore,db:Economy,blocked:(g:string,c:string)=>boolean){
 const kind=communityCommandKind(m.content);if(!kind)return false;
 const notify=async(content:string)=>{await m.author.send({content,allowedMentions:noMentions}).catch(()=>{});};
 try{
  authorizePanelPublication(m.author.id,m.member?.permissions.has(P.ManageGuild)??false);
  const g=m.guildId,c=m.channel;
  const args=m.content.trim().replace(/^\.\s*(showcase|sugestoes|eventos)/i,'').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if(args.length){
   if(kind!=='eventos')throw new RuleError('Use .'+kind+' sem argumentos.');
   if(args[0]==='status'&&args.length===1){const s=store.schedules(g);await notify(s.length?s.map(scheduleLabel).join('\n'):'Eventos automáticos desativados.');return true;}
   if(args[0]==='desativar'&&args.length===1){store.disable(g);db.audit(m.id,g,m.author.id,'Eventos automáticos desativados');await notify('Novos eventos automáticos desativados. Eventos já publicados seguem até o encerramento.');return true;}
   if(args[0]!=='diario'&&args[0]!=='semanal')throw new RuleError('Use .eventos diario 19:00, .eventos semanal sab 19:00, .eventos status ou .eventos desativar.');
   const panel=store.panel(g,'eventos');if(!panel||blocked(g,panel.channel))throw new RuleError('Publique primeiro .eventos no canal apropriado.');
   const cadence=args[0] as Cadence,s=parseSchedule(cadence,args.slice(1));store.schedule(g,cadence,s.minute,s.weekday);
   db.audit(m.id,g,m.author.id,'Agenda de eventos configurada: '+cadence);
   await notify('Agenda ativada: '+scheduleLabel({guild:g,cadence,...s})+'.');return true;
  }
  if(c.type!==ChannelType.GuildText||blocked(g,c.id))throw new RuleError('Use um canal de texto comum, não um canal de tickets ou anti-scam.');
  if(!m.deletable)throw new RuleError('Conceda ao Nyvox Gerenciar mensagens para publicar sem exibir o comando.');
  const me=m.guild.members.me??await m.guild.members.fetchMe();
  const permissions=c.permissionsFor(me);
  if(!permissions?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory]))throw new RuleError('Conceda ao Nyvox Ver canal, Enviar mensagens e Ler histórico.');
  const key=g+':'+kind;if(configuring.has(key))throw new RuleError('Já existe uma publicação em andamento.');configuring.add(key);
  try{
   const image=m.attachments.find(a=>(a.contentType||'').startsWith('image/')||/\.(png|jpe?g|webp|gif)(\?|$)/i.test(a.url));
   if(image){
    if(!permissions.has(P.AttachFiles))throw new RuleError('Conceda ao Nyvox Anexar arquivos para usar um banner.');
    await persistCommunityBanner(kind,image);
   }
   const previous=store.panel(g,kind);
   const payload=communityPanel(kind);
   if(previous?.channel===c.id){
    const old=await c.messages.fetch(previous.message).catch(()=>null);
    if(old?.author.id===me.id){await old.edit({...payload,attachments:[]});await removeInvocation(m);db.audit(m.id,g,m.author.id,'Painel '+kind+' atualizado');return true;}
   }
   const posted=await c.send({...payload,nonce:m.id,enforceNonce:true});store.setPanel(g,kind,c.id,posted.id);
   db.audit(m.id,g,m.author.id,'Painel '+kind+' publicado');
   if(!await removeInvocation(m))await notify('Painel publicado, mas não consegui apagar seu comando.');
  }finally{configuring.delete(key);}
 }catch(e){await notify(e instanceof RuleError?e.message:'Não foi possível publicar ou configurar o painel.');}
 return true;
}
const refreshing=new Map<string,Promise<void>>();
function refresh(client:Client,store:CommunityStore,g:string,id:string){
 const task=(refreshing.get(id)??Promise.resolve()).catch(()=>{}).then(async()=>{
  const p=store.get(g,id);if(!p?.message)return;
  const c=await client.channels.fetch(p.channel);if(c?.type!==ChannelType.GuildText||c.guildId!==g)return;
  const m=await c.messages.fetch(p.message);if(m.author.id!==client.user?.id)return;
  const current=store.get(g,id);if(current)await m.edit(communityPost(current,store.counts(id)));
 }).catch(()=>{console.warn('Nyvox: não foi possível atualizar publicação comunitária.');});
 refreshing.set(id,task);void task.finally(()=>{if(refreshing.get(id)===task)refreshing.delete(id);});return task;
}
const submissionBusy=new Set<string>();
export async function communityInteraction(i:ButtonInteraction|ModalSubmitInteraction,store:CommunityStore,db:Economy,blocked:(g:string,c:string)=>boolean){
 if(!i.customId.startsWith(prefix))return false;
 const reply=async(content:string)=>{if(i.deferred||i.replied)await i.editReply({content,components:[],allowedMentions:noMentions});else await i.reply({content,flags:MessageFlags.Ephemeral,allowedMentions:noMentions});};
 try{
  if(!i.guildId||!i.guild||!i.channelId||i.user.bot||blocked(i.guildId,i.channelId))throw new RuleError('Use um canal comunitário válido.');
  const g=i.guildId,u=i.user.id,channelId=i.channelId;
  const [action,a,b,c,...extra]=i.customId.slice(prefix.length).split(':');
  if(extra.length)throw new RuleError('Ação inválida.');
  if(i.isButton()&&i.message.author.id!==i.client.user.id)throw new RuleError('Painel inválido.');
  function panel(kind:Kind,id:string){const p=store.panel(g,kind);if(!p||p.channel!==i.channelId||(!i.isModalSubmit()&&p.message!==id)||(i.isModalSubmit()&&!store.panelMessageValid(g,kind,p.channel,id)))throw new RuleError('Abra o painel atual.');return p;}
  if(i.isButton()&&action==='open'&&(a==='showcase'||a==='sugestoes')&&!b&&!c){panel(a,i.message.id);await i.showModal(communityModal(a,u,i.message.id));return true;}
  if(i.isButton()&&action==='browse'&&(a==='showcase'||a==='sugestoes')&&!b&&!c){panel(a,i.message.id);const recent=store.recent(g,a,channelId);await reply(recent.length?recent.map(p=>'**'+escapeMarkdown(p.title)+'** — [Abrir publicação](https://discord.com/channels/'+g+'/'+p.channel+'/'+p.message+')').join('\n'):'Nenhuma publicação disponível.');return true;}
  if(i.isButton()&&(action==='agenda'||action==='active')&&!a){panel('eventos',i.message.id);
   if(action==='agenda'){const s=store.schedules(g);await reply(s.length?s.map(scheduleLabel).join('\n'):'Nenhum horário configurado pela equipe.');}
   else{const active=store.active(g);await reply(active.length?active.map(p=>p.title+' — https://discord.com/channels/'+g+'/'+p.channel+'/'+p.message).join('\n'):'Nenhum evento ativo no momento.');}return true;
  }
  if(i.isModalSubmit()&&action==='submit'&&(a==='showcase'||a==='sugestoes')&&b===u&&c){
   panel(a,c);const key=g+':'+a+':'+u;if(submissionBusy.has(key))throw new RuleError('Publicação em andamento.');submissionBusy.add(key);
   try{
    const title=cleanText(i.fields.getTextInputValue('title'),70),body=cleanText(i.fields.getTextInputValue('body'),900);
    const category=a==='showcase'?projectCategory(i.fields.getTextInputValue('category')):'',url=a==='showcase'?projectURL(i.fields.getTextInputValue('url')):'',image=a==='showcase'?projectURL(i.fields.getTextInputValue('image'),true):'';
    await i.deferReply({flags:MessageFlags.Ephemeral});
    const ch=await i.guild.channels.fetch(channelId);
    if(ch?.type!==ChannelType.GuildText)throw new RuleError('Canal indisponível.');
    panel(a,c);
    const post=store.submit(g,ch.id,a,u,title,body,category,url,image);
    try{const msg=await ch.send({...communityPost(post,store.counts(post.id)),nonce:post.id,enforceNonce:true});store.posted(g,post.id,msg.id);}catch(e){store.discard(g,post.id);throw e;}
    await reply('Publicado com sucesso.');return true;
   }finally{submissionBusy.delete(key);}
  }
  if(!i.isButton()||!a||!/^[a-f0-9]{16}$/.test(a))throw new RuleError('Ação inválida.');
  const post=store.get(g,a);if(!post||post.channel!==i.channelId||!post.message)throw new RuleError('Publicação não encontrada.');
  if(action==='answer'){
   if(b!==u||c===undefined||!i.message.flags.has(MessageFlags.Ephemeral)||!/^[0-3]$/.test(c))throw new RuleError('Abra sua própria participação.');
   await i.deferReply({flags:MessageFlags.Ephemeral});
   const result=store.answer(g,a,u,Number(c));
   if(result.correct){const credited=db.communityReward(g,u,a,result.reward);await reply(credited?'Resposta correta! Você recebeu '+result.reward+' moedas virtuais.':'Resposta correta. Recompensa já registrada.');}
   else await reply('Resposta registrada. Você não recebeu recompensa.');
   await refresh(i.client,store,g,a);return true;
  }
  if(b||c||i.message.id!==post.message)throw new RuleError('Abra a publicação original.');
  if(action==='join'){
   if(post.kind!=='eventos'||post.status!=='open'||post.expires<=Date.now())throw new RuleError('Evento encerrado.');
   const options=JSON.parse(post.options) as string[];
   await i.reply({content:'**'+escapeMarkdown(post.title)+'**\n'+escapeMarkdown(post.body)+'\n\nEscolha uma alternativa. Você só pode registrar uma resposta.',components:[row(...options.map((option,n)=>button('answer:'+a+':'+u+':'+n,option.slice(0,80),ButtonStyle.Primary)))],flags:MessageFlags.Ephemeral,allowedMentions:noMentions});return true;
  }
  if(action==='up'||action==='down'){
   await i.deferReply({flags:MessageFlags.Ephemeral});const message=store.vote(g,a,u,action==='up'?1:-1);await reply(message);await refresh(i.client,store,g,a);return true;
  }
  if(['approve','reject','remove'].includes(action)){
   authorizePanelPublication(u,i.memberPermissions?.has(P.ManageGuild)??false);
   await i.deferReply({flags:MessageFlags.Ephemeral});
   store.decide(g,a,action==='approve'?'approved':action==='reject'?'rejected':'removed');
   db.audit(i.id,g,u,'Publicação comunitária '+action+' '+a);await reply('Decisão registrada.');await refresh(i.client,store,g,a);return true;
  }
  throw new RuleError('Ação inválida.');
 }catch(e){await reply(e instanceof RuleError?e.message:'Não foi possível concluir a ação. Tente novamente.').catch(()=>{});}
 return true;
}
let running=false;
export async function tickCommunity(client:Client,store:CommunityStore,blocked:(g:string,c:string)=>boolean,now=Date.now()){
 if(running||!client.isReady())return;running=true;
 try{
  for(const p of store.expired(now)){store.closeEvent(p.guild,p.id);await refresh(client,store,p.guild,p.id);}
  for(const s of store.schedules()){
   try{
    const slot=dueSlot(s,now);if(!slot)continue;
    const panel=store.panel(s.guild,'eventos');if(!panel||blocked(s.guild,panel.channel))continue;
    const p=store.reserve(s,slot,now);if(!p||p.message||p.status!=='open'||p.channel!==panel.channel)continue;
    const c=await client.channels.fetch(p.channel);
    if(c?.type!==ChannelType.GuildText||c.guildId!==p.guild||blocked(p.guild,p.channel))continue;
    const me=c.guild.members.me??await c.guild.members.fetchMe();if(!c.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory]))continue;
    // Re-read configuration after asynchronous calls to avoid publishing after disable.
    if(!store.schedules(s.guild).some(x=>x.cadence===s.cadence&&x.minute===s.minute&&x.weekday===s.weekday)||store.panel(s.guild,'eventos')?.channel!==c.id)continue;
    const message=await c.send({...communityPost(p,store.counts(p.id),now),nonce:p.id,enforceNonce:true});store.posted(p.guild,p.id,message.id);
   }catch{console.warn('Nyvox: evento automático não publicado; será tentado novamente dentro da janela de 15 minutos.');}
  }
 }catch{console.warn('Nyvox: falha na agenda comunitária.');}
 finally{running=false;}
}


export async function refreshCommunityPanels(
 client:Client,
 store:CommunityStore,
 blocked:(guild:string,channel:string)=>boolean,
 kinds:readonly Kind[]=KINDS
){
 let updated=0,failed=0,configured=0;
 if(!client.isReady())return {updated,failed:kinds.length};
 for(const guild of client.guilds.cache.values()){
  for(const kind of kinds){
   const config=store.panel(guild.id,kind);
   if(!config)continue;
   configured++;
   try{
    if(blocked(guild.id,config.channel))throw new RuleError('Canal bloqueado para publicação.');
    const channel=await guild.channels.fetch(config.channel,{force:true});
    if(channel?.type!==ChannelType.GuildText||channel.guildId!==guild.id)throw new RuleError('Canal não encontrado.');
    const me=guild.members.me??await guild.members.fetchMe();
    const permissions=channel.permissionsFor(me);
    if(!permissions?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory]))throw new RuleError('Permissões insuficientes.');
    const current=await channel.messages.fetch(config.message).catch(error=>{
     if(error&&typeof error==='object'&&'code' in error&&error.code===10008)return null;
     throw error;
    });
    if(current&&current.author.id!==client.user?.id)throw new RuleError('A mensagem cadastrada não pertence ao bot.');
    const payload=communityPanel(kind,true);
    if(payload.files.length&&!permissions.has(P.AttachFiles))throw new RuleError('Permissão Anexar arquivos ausente.');
    const posted=current?await current.edit({...payload,attachments:[]}):await channel.send(payload);
    store.rotatePanel(guild.id,kind,channel.id,posted.id);
    updated++;
    console.log('[Painéis] '+kind+' atualizado em '+guild.id+'; mensagem '+posted.id);
   }catch(error){
    failed++;
    console.warn('[Painéis] '+kind+' não atualizado em '+guild.id+': '+(error instanceof Error?error.message:'falha'));
   }
  }
 }
 // Ausência de painel comunitário configurado é um estado válido, não uma falha.
 // Só contabilizamos erro quando havia configuração e a atualização falhou.
 return {updated,failed};
}
