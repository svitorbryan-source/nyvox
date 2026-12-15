import {containerPayload,embedContainer} from './container-view.ts';
import {ComponentType} from 'discord.js';
import {ActionRowBuilder,AttachmentBuilder,MediaGalleryBuilder,MediaGalleryItemBuilder,ButtonBuilder,ButtonStyle,ChannelType,MessageFlags,PermissionFlagsBits as P,OverwriteType,SlashCommandBuilder,StringSelectMenuBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,escapeMarkdown} from 'discord.js';
import type {Interaction,ChatInputCommandInteraction,Guild,TextChannel,GuildMember,ButtonInteraction,Attachment,Message} from 'discord.js';
import {TOPICS,topicFor,ticketActor} from './ticket-store.ts';
import type {TicketStore,Ticket,TicketConfig} from './ticket-store.ts';
import {RuleError} from './economy.ts';
import {embed} from './views.ts';
import {panelHeader,panelText,panelSeparator} from './panel-style.ts';
import type {StaffLogs} from './staff-logs.ts';
export const ticketDefinition=new SlashCommandBuilder().setName('ticket').setDescription('Central de atendimento Nyvox').setDMPermission(false)
 .addSubcommand(s=>s.setName('painel').setDescription('Configure o cargo de atendimento e publique o painel neste canal').addRoleOption(o=>o.setName('equipe').setDescription('Cargo autorizado a atender tickets').setRequired(true)).addAttachmentOption(o=>o.setName('imagem').setDescription('Imagem do painel (PNG, JPG, GIF ou WEBP; até 4 MB)').setRequired(false)))
 .addSubcommand(s=>s.setName('ativos').setDescription('Liste os tickets ativos (equipe)'))
 .addSubcommand(s=>s.setName('status').setDescription('Consulte o status do ticket neste canal'))
 .addSubcommand(s=>s.setName('transferir').setDescription('Transfira o atendimento para outro membro da equipe').addUserOption(o=>o.setName('membro').setDescription('Novo responsável').setRequired(true)))
 .addSubcommand(s=>s.setName('prioridade').setDescription('Defina a prioridade deste atendimento').addStringOption(o=>o.setName('nivel').setDescription('Nível de prioridade').setRequired(true).addChoices({name:'Baixa',value:'baixa'},{name:'Normal',value:'normal'},{name:'Alta',value:'alta'},{name:'Urgente',value:'urgente'})))
 .addSubcommand(s=>s.setName('avaliar').setDescription('Avalie seu último atendimento encerrado nas últimas 24 horas').addIntegerOption(o=>o.setName('nota').setDescription('Nota de 1 a 5').setMinValue(1).setMaxValue(5).setRequired(true)));
const color=0x8b5cf6;
const mention=(id:string)=>'<@'+id+'>';
const channelMention=(id:string)=>'<#'+id+'>';
const privatePermissions=[P.ViewChannel,P.SendMessages,P.ReadMessageHistory,P.AttachFiles,P.EmbedLinks];
const requiredBot=[...privatePermissions,P.ManageChannels,P.ManageRoles];
const noMentions={parse:[] as []};
const marker=(id:string)=>'nyvox-ticket:'+id;
const busy=new Set<string>();
function ticketImageFormat(data:Buffer){
 if(data.length<4||data.length>4*1024*1024)return;
 if(data.length>=13&&['GIF87a','GIF89a'].includes(data.subarray(0,6).toString('ascii')))return 'gif';
 if(data.length>=24&&data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&data.subarray(12,16).toString('ascii')==='IHDR')return 'png';
 if(data.length>=4&&data[0]===255&&data[1]===216&&data[2]===255&&data[data.length-2]===255&&data[data.length-1]===217)return 'jpg';
 if(data.length>=20&&data.subarray(0,4).toString('ascii')==='RIFF'&&data.subarray(8,12).toString('ascii')==='WEBP'&&['VP8 ','VP8L','VP8X'].includes(data.subarray(12,16).toString('ascii')))return 'webp';
}
async function downloadTicketImage(a:Attachment){
 const ext=/\.(gif|png|jpe?g|webp)$/i.exec(a.name??'')?.[1].toLowerCase().replace('jpeg','jpg');
 const url=new URL(a.url);
 if(a.size>4*1024*1024||!ext||url.protocol!=='https:'||!['cdn.discordapp.com','media.discordapp.net'].includes(url.hostname)||url.username||url.password||url.port)throw new RuleError('Anexe PNG, JPG, GIF ou WEBP válido de até 4 MB pelo Discord.');
 const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok||!response.body)throw new RuleError('Não consegui baixar a imagem. Envie novamente.');
 const reader=response.body.getReader(),parts:Buffer[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4*1024*1024){await reader.cancel();throw new RuleError('A imagem excede 4 MB.');}parts.push(Buffer.from(value));}}finally{reader.releaseLock();}
 const data=Buffer.concat(parts),format=ticketImageFormat(data);
 if(!format||format!==ext)throw new RuleError('O conteúdo da imagem não corresponde à extensão do arquivo.');
 return {name:'ticket-nyvox.'+format,attachment:data};
}

export function ticketPanel(name='Vexora',thumbnail?:string,_allowBanner=true,banner?:{name:string;attachment:Buffer}){
 const {container}=panelHeader('ticket',name+' | Tickets',thumbnail,false);
 const files=banner?[{name:banner.name,attachment:banner.attachment}]:[];
 if(banner)container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://'+banner.name).setDescription('Imagem do painel de atendimento')));
 container.addSeparatorComponents(panelSeparator())
 .addTextDisplayComponents(panelText('Para direcionarmos seu atendimento de forma mais eficiente, selecione uma das opções abaixo. Nossa equipe estará à disposição para ajudar.'))
 .addTextDisplayComponents(panelText('### Suporte\n• Destinado a esclarecer dúvidas, reportar erros e solicitar auxílio técnico nos projetos e serviços.'))
 .addTextDisplayComponents(panelText('### Pagamento / VIP\n• Destinado a dúvidas sobre pagamentos, Pix, ativação de benefícios VIP e cobranças, quando aplicável.'))
 .addTextDisplayComponents(panelText('### Denúncia\n• Destinado a comunicar condutas inadequadas ou violações das regras à equipe responsável.'))
 .addTextDisplayComponents(panelText('### Parceria\n• Destinado a propostas de parceria e colaboração com a comunidade Vexora.'))
 .addTextDisplayComponents(panelText('Pedimos que não abra tickets por brincadeira. Respeite a equipe e os demais membros. Não compartilhe senhas ou dados financeiros sensíveis. Ao encerrar, o canal e as mensagens serão excluídos.'))
 .addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('**Selecione uma opção abaixo!**'))
 .addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId('nyvox:ticket:open').setPlaceholder('Selecione uma opção').addOptions({label:'Suporte',value:'suporte',emoji:'💬',description:'Dúvidas, erros e auxílio técnico'},{label:'Pagamento / VIP',value:'compras',emoji:'💳',description:'Pagamentos, benefícios e cobranças'},{label:'Denúncia',value:'denuncia',emoji:'🛡️',description:'Reporte uma situação à equipe'},{label:'Parceria',value:'parceria',emoji:'🤝',description:'Propostas de parceria e colaboração'})));
 return {components:[container],files,flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
export function ticketPanelTopic(topic:string){return ['suporte','compras','denuncia','parceria'].includes(topic);}
export function ticketOverwrites(g:string,bot:string,role:string,owner?:string):{id:string;type:OverwriteType;allow?:bigint[];deny?:bigint[]}[]{
 if(g===role||bot===owner)throw new RuleError('Cargo ou solicitante inválido.');
 return [{id:g,type:OverwriteType.Role,deny:[P.ViewChannel]},{id:role,type:OverwriteType.Role,allow:privatePermissions},{id:bot,type:OverwriteType.Member,allow:requiredBot},...(owner?[{id:owner,type:OverwriteType.Member,allow:privatePermissions}]:[])];
}
function priorityLabel(t:Ticket){return ({baixa:'Baixa',normal:'Normal',alta:'Alta',urgente:'Urgente'})[t.priority??'normal'];}
function ticketView(t:Ticket){
 const topic=topicFor(t.topic);
 return embed('🎫 ┃ Atendimento #'+t.id.slice(-6),'**'+(t.status==='closed'?'🔒 Atendimento encerrado':t.claimed?'🟣 Atendimento em andamento':'🟢 Aguardando atendimento')+'**\n\n'+mention(t.owner)+', nossa equipe está à disposição.').setColor(t.status==='closed'?0x747f8d:t.claimed?color:0x57f287).addFields({name:'Assunto',value:topic?.name??'Atendimento',inline:true},{name:'Solicitante',value:mention(t.owner),inline:true},{name:'Responsável',value:t.claimed?mention(t.claimed):'Aguardando equipe'},{name:'Prioridade',value:priorityLabel(t)},{name:'Orientações',value:'Envie os detalhes neste canal. Não compartilhe senhas ou dados financeiros sensíveis.'}).setFooter({text:'Nyvox • Atendimento privado'});
}
function controls(t:Ticket){
 return new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:ticket:claim:'+t.id).setLabel(t.claimed?'Assumido':'Assumir').setEmoji('🙋').setStyle(ButtonStyle.Primary).setDisabled(Boolean(t.claimed)||t.status!=='open'),new ButtonBuilder().setCustomId('nyvox:ticket:close:'+t.id).setLabel('Encerrar').setEmoji('🔒').setStyle(ButtonStyle.Danger).setDisabled(t.status!=='open'));
}
export function ticketRatingPrompt(t:Ticket,serverName:string){
 return {...containerPayload([embed('⭐ Como foi seu atendimento?','Seu ticket **#'+t.id.slice(-6)+'** em **'+escapeMarkdown(serverName)+'** foi encerrado.\n\nAvalie de 1 a 5 e, se quiser, deixe um comentário. Sua opinião ajuda a equipe a melhorar.\n\n-# Disponível por 24 horas • Não envie informações pessoais ou senhas.').setColor(0x8b5cf6)],[new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:ticket:rate:'+t.guild+':'+t.id).setLabel('Avaliar atendimento').setEmoji('⭐').setStyle(ButtonStyle.Primary))]),allowedMentions:noMentions};
}
export function ticketRatingModal(guild:string,id:string){
 return new ModalBuilder().setCustomId('nyvox:ticket:rating:'+guild+':'+id).setTitle('Avaliar atendimento')
 .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('nota').setLabel('Qual sua nota de 1 a 5?').setPlaceholder('1 = ruim • 5 = excelente').setStyle(TextInputStyle.Short).setRequired(true).setMinLength(1).setMaxLength(1)),
 new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('comentario').setLabel('Comentário (opcional)').setPlaceholder('Como podemos melhorar? Não envie dados pessoais.').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(500)));
}
export async function sendTicketRating(g:Guild,t:Ticket){
 try{if(t.guild!==g.id||t.status!=='closed')return false;const u=await g.client.users.fetch(t.owner);if(u.bot)return false;await u.send(ticketRatingPrompt(t,g.name));return true;}catch{return false;}
}
async function guildMember(g:Guild,id:string){return g.members.fetch({user:id,force:true});}
function staff(m:GuildMember,role:string){return m.id===m.guild.ownerId||m.permissions.has(P.Administrator)||m.roles.cache.has(role);}
async function verifyBot(g:Guild,role:string){
 const me=await g.members.fetchMe({force:true});
 if(!me.permissions.has(requiredBot))throw new RuleError('Conceda ao Nyvox Gerenciar canais, Gerenciar cargos, Ver canal, Enviar mensagens, Ler histórico, Anexar arquivos e Inserir links.');
 const r=await g.roles.fetch(role,{force:true});
 if(!r||r.id===g.id||r.managed)throw new RuleError('Configure um cargo de atendimento válido com /ticket painel.');
 if(!me.permissions.has(P.Administrator)&&r.comparePositionTo(me.roles.highest)>=0)throw new RuleError('Posicione o cargo do Nyvox acima do cargo de atendimento.');
 return me;
}
function unknownChannel(e:unknown){return typeof e==='object'&&e!==null&&'code' in e&&e.code===10003;}
async function getChannel(g:Guild,id:string){
 try{return await g.channels.fetch(id,{force:true});}catch(e){if(unknownChannel(e))return null;throw e;}
}
async function setup(i:ChatInputCommandInteraction,store:TicketStore){
 if(!i.guild||!i.channelId||!i.memberPermissions?.has(P.ManageGuild))throw new RuleError('Somente quem tem Gerenciar servidor pode configurar o atendimento.');
 const g=i.guild,key='setup:'+g.id;
 if(busy.has(key))throw new RuleError('Configuração em andamento.');
 busy.add(key);
 try{
  await i.deferReply({flags:MessageFlags.Ephemeral});
  const role=i.options.getRole('equipe',true),me=await verifyBot(g,role.id);
  const upload=i.options.getAttachment('imagem');
  if(upload)store.saveBanner(g.id,(await downloadTicketImage(upload)).attachment);
  const panel=await getChannel(g,i.channelId);
  if(store.byChannel(g.id,i.channelId))throw new RuleError('Publique o painel no canal de abertura, fora de um atendimento privado.');
  if(!panel||panel.type!==ChannelType.GuildText||!panel.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.EmbedLinks,P.ReadMessageHistory]))throw new RuleError('Execute em um canal de texto onde o Nyvox possa enviar e ler mensagens.');
  const old=store.config(g.id);
  let cat=old?await getChannel(g,old.category):null;
  if(old&&cat&&old.role!==role.id)throw new RuleError('A central já usa outro cargo. Mantenha esse cargo; não alteramos acesso de tickets existentes automaticamente.');
  if(cat&&cat.type!==ChannelType.GuildCategory)throw new RuleError('Categoria configurada inválida.');
  if(!cat)cat=await g.channels.create({name:'🎫・ATENDIMENTOS',type:ChannelType.GuildCategory,permissionOverwrites:ticketOverwrites(g.id,me.id,role.id),reason:'Nyvox: central de atendimento'});
  if(!cat.permissionsFor(me)?.has([P.ViewChannel,P.ManageChannels,P.ManageRoles]))throw new RuleError('O Nyvox não pode gerenciar a categoria de atendimento.');
  const prev=old?.panel===panel.id?await panel.messages.fetch(old.message).catch(()=>null):null;
  const msg=await publishTicketPanel(g,panel,prev?.author.id===me.id?prev:null,store);
  store.configure({guild:g.id,role:role.id,category:cat.id,panel:panel.id,message:msg.id});
  await i.editReply({content:'✅ Painel publicado em '+channelMention(panel.id)+'. Categoria privada: **'+escapeMarkdown(cat.name)+'**. Equipe: <@&'+role.id+'>. Administradores do Discord também podem acessar.',allowedMentions:noMentions});
 }finally{busy.delete(key);}
}

/** Prefix setup reuses the persisted per-guild configuration created by /ticket painel.
 * The command can be sent from any staff channel; the panel is republished in its configured channel. */
export async function ticketPanelPrefix(m:Message,store:TicketStore):Promise<boolean>{
if(!/^\.\s*painel\s+ticket\s*$/i.test(m.content))return false;
 const reply=async(content:string)=>{if(m.channel.isSendable())await m.channel.send({content,allowedMentions:noMentions}).catch(()=>{});};
 try{
  if(!m.guild||!m.member||(!m.member.permissions.has(P.ManageGuild)&&m.author.id!==m.guild.ownerId))
   throw new RuleError('Somente a equipe autorizada pode configurar o painel de tickets.');
  const g=m.guild,key='setup:'+g.id;
  if(busy.has(key))throw new RuleError('Configuração de tickets em andamento.');
  busy.add(key);
  try{
   if(m.attachments.size!==1)throw new RuleError('Anexe uma única imagem PNG, JPG, GIF ou WEBP de até 4 MB na mesma mensagem do comando .painel ticket.');
   const upload=m.attachments.first();
   if(!upload)throw new RuleError('Não encontrei a imagem anexada. Envie .painel ticket com a imagem na mesma mensagem.');
   const banner=await downloadTicketImage(upload);
   const config=store.config(g.id);
   if(!config)throw new RuleError('Configure a central primeiro com /ticket painel. Depois, use .painel ticket com a imagem anexada para atualizar o banner.');
   const me=await verifyBot(g,config.role);
   const panel=await getChannel(g,config.panel);
   if(!panel||panel.type!==ChannelType.GuildText)throw new RuleError('O canal configurado para o painel de tickets não foi encontrado ou não é um canal de texto.');
   if(store.byChannel(g.id,panel.id))throw new RuleError('O canal configurado para o painel está registrado como ticket. Reconfigure com /ticket painel em um canal público.');
   if(!panel.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory,P.AttachFiles]))
    throw new RuleError('Conceda ao Nyvox Ver canal, Enviar mensagens, Ler histórico e Anexar arquivos no canal configurado para o painel.');
   const cat=await getChannel(g,config.category);
   if(!cat||cat.type!==ChannelType.GuildCategory)throw new RuleError('A categoria configurada para os tickets não foi encontrada. Reconfigure com /ticket painel.');
   if(!cat.permissionsFor(me)?.has([P.ViewChannel,P.ManageChannels,P.ManageRoles]))
    throw new RuleError('O Nyvox não tem permissões suficientes na categoria de tickets.');
   store.saveBanner(g.id,banner.attachment);
   const prev=await panel.messages.fetch(config.message).catch(()=>null);
   const msg=await publishTicketPanel(g,panel,prev?.author.id===me.id?prev:null,store);
   store.rotatePanelMessage({...config,message:msg.id});
   await reply('✅ Banner atualizado. Painel de tickets publicado em <#'+panel.id+'>.');
   await m.delete().catch(()=>{});
  }finally{busy.delete(key);}
 }catch(e){
  const message=e instanceof RuleError?e.message:'Não foi possível configurar o painel de tickets. Confira as permissões do Nyvox e os logs.';
  if(!(e instanceof RuleError))console.error('Tickets prefix:',e instanceof Error?e.name:'Erro');
  await reply(message);
 }
 return true;
}
async function reconcile(g:Guild,t:Ticket,store:TicketStore){
 if(t.channel){
  const ch=await getChannel(g,t.channel);
  if(ch?.type===ChannelType.GuildText)return t;
  if(ch)throw new RuleError('Canal do atendimento alterado. Contate a equipe.');
  store.finish(g.id,t.id,'canal-removido');
  return undefined;
 }
 const channels=await g.channels.fetch();
 const matches=channels.filter(c=>c?.type===ChannelType.GuildText&&c.parentId===t.category&&c.topic===marker(t.id));
 if(matches.size>1)throw new RuleError('Há canais duplicados. Contate a equipe.');
 const ch=matches.first();
 if(ch)return store.attach(g.id,t.id,ch.id);
 if(store.discardPending(g.id,t.id))return undefined;
 throw new RuleError('Seu atendimento está sendo criado. Tente novamente em um minuto.');
}
async function openTicket(i:import('discord.js').ModalSubmitInteraction,store:TicketStore,topic:string,panelId:string,logs?:StaffLogs){
 if(!i.guild||!i.channelId||i.user.bot)throw new RuleError('Use o painel em um servidor.');
 const g=i.guild,channelId=i.channelId,key='user:'+g.id+':'+i.user.id;
 if(busy.has(key))throw new RuleError('Seu atendimento já está sendo processado.');
 busy.add(key);
 try{
  await i.deferReply({flags:MessageFlags.Ephemeral});
  const config=store.config(g.id);
  if(!config||!store.panelMessageValid(g.id,channelId,panelId)||!ticketPanelTopic(topic))throw new RuleError('Painel antigo ou inválido. Abra o painel atual.');
  await guildMember(g,i.user.id);
  const me=await verifyBot(g,config.role);
  const cat=await getChannel(g,config.category);
  if(!cat||cat.type!==ChannelType.GuildCategory||!cat.permissionsFor(me)?.has([P.ViewChannel,P.ManageChannels,P.ManageRoles]))throw new RuleError('A categoria de atendimento está indisponível. Avise a equipe.');
  const existing=store.active(g.id,i.user.id);
  if(existing){
   const current=await reconcile(g,existing,store);
   if(current?.channel){await i.editReply('Você já tem um atendimento: '+channelMention(current.channel));return;}
  }
  const body=i.fields.getTextInputValue('motivo').trim();
  if(body.length<5||body.length>500)throw new RuleError('Informe um motivo de 5 a 500 caracteres.');
  const t=store.reserve(config,i.user.id,topic,i.id);
  // Explicit channel overwrites, independent from category sync. No public fallback.
  const ch=await g.channels.create({name:'ticket-'+t.id.slice(-8),type:ChannelType.GuildText,parent:cat.id,topic:marker(t.id),permissionOverwrites:ticketOverwrites(g.id,me.id,t.role,t.owner),reason:'Nyvox: atendimento solicitado'});
  const live=store.attach(g.id,t.id,ch.id);
  void logs?.ticket(g,live,'aberto');
  await ch.send({...containerPayload([ticketView(live),embed('📩 Motivo informado',escapeMarkdown(body))],[controls(live)]),allowedMentions:noMentions});
  await ch.send({content:'👋 '+mention(live.owner)+', seu atendimento foi aberto! Nossa equipe já vai te atender. Ao finalizar, você receberá uma avaliação no privado (ou use `/ticket avaliar`).',allowedMentions:{parse:[],users:[live.owner]}});
  await i.editReply({content:'✅ Atendimento criado: '+channelMention(ch.id),allowedMentions:noMentions});
 }finally{busy.delete(key);}
}
async function scoped(i:ButtonInteraction,store:TicketStore,id:string){
 if(!i.guild||!i.channelId)throw new RuleError('Use no canal do atendimento.');
 const t=store.get(i.guild.id,id);
 if(!t||t.channel!==i.channelId||t.status!=='open')throw new RuleError('Atendimento indisponível ou já encerrado.');
 const ch=await getChannel(i.guild,i.channelId);
 const m=await guildMember(i.guild,i.user.id);
 if(!ch||ch.type!==ChannelType.GuildText||!ch.permissionsFor(m)?.has(P.ViewChannel))throw new RuleError('Sem acesso a este atendimento.');
 return {t,ch,m,isStaff:staff(m,t.role)};
}
async function ticketCommand(i:ChatInputCommandInteraction,store:TicketStore,logs?:StaffLogs){
 if(!i.guild||!i.channelId)throw new RuleError('Use em um servidor.');
 const sub=i.options.getSubcommand();
 if(sub==='painel')return setup(i,store);
 if(sub==='avaliar'){const n=i.options.getInteger('nota',true);const t=store.rate(i.guild.id,i.user.id,n);void logs?.ticket(i.guild,t,'avaliado',n);await i.reply({content:'Obrigado! Sua avaliação foi registrada.',flags:MessageFlags.Ephemeral});return;}
 await i.deferReply({flags:MessageFlags.Ephemeral});
 const m=await guildMember(i.guild,i.user.id);
 if(sub==='ativos'){
  const cfg=store.config(i.guild.id);
  if(!cfg||!staff(m,cfg.role))throw new RuleError('Somente a equipe de atendimento pode consultar a fila.');
  const rows=store.list(i.guild.id).filter(t=>staff(m,t.role));
  const visible:Ticket[]=[];
  for(const t of rows){
   if(!t.channel){if(m.permissions.has(P.Administrator)||m.id===i.guild.ownerId)visible.push(t);continue;}
   const ch=await getChannel(i.guild,t.channel);
   if(ch?.type===ChannelType.GuildText&&ch.permissionsFor(m)?.has(P.ViewChannel))visible.push(t);
  }
  await i.editReply(containerPayload([embed('📋 ┃ Fila de atendimento',visible.map(t=>(t.claimed?'🟣':'🟢')+' '+(t.channel?channelMention(t.channel):'Criação pendente')+' · '+priorityLabel(t)+' · '+(topicFor(t.topic)?.name??'Atendimento')).join('\n')||'Nenhum atendimento ativo visível.').setFooter({text:'Até 20 atendimentos, por prioridade e ordem de abertura'})]));return;
 }
 if(sub==='transferir'||sub==='prioridade'){
  const g=i.guild,t=store.byChannel(g.id,i.channelId);
  if(!t||t.status!=='open'||!staff(m,t.role))throw new RuleError('Apenas a equipe pode alterar um atendimento ativo.');
  const ch=await getChannel(g,i.channelId);
  if(ch?.type!==ChannelType.GuildText||ch.parentId!==t.category||ch.topic!==marker(t.id)||!ch.permissionsFor(m)?.has(P.ViewChannel))throw new RuleError('Canal do atendimento inválido ou sem acesso.');
  const key='ticket:'+g.id+':'+t.id;
  if(busy.has(key))throw new RuleError('Atendimento em processamento.');
  busy.add(key);
  try{
   let updated:Ticket,description:string;
   if(sub==='transferir'){
    const target=await guildMember(g,i.options.getUser('membro',true).id);
    if(target.user.bot||!staff(target,t.role)||!ch.permissionsFor(target)?.has(P.ViewChannel))throw new RuleError('Escolha um membro da equipe com acesso a este atendimento.');
    updated=store.transfer(g.id,t.id,target.id);
    description='**Novo responsável:** '+mention(target.id);
   }else{
    updated=store.setPriority(g.id,t.id,i.options.getString('nivel',true));
    description='**Prioridade:** '+priorityLabel(updated);
   }
   // Refresh the original V2 controls when the opening message is still in recent history.
   try{
    const recent=await ch.messages.fetch({limit:100});
    const original=recent.find(msg=>msg.author.id===i.client.user.id&&msg.flags.has(MessageFlags.IsComponentsV2)&&msg.components.some(c=>c.type===ComponentType.ActionRow&&c.components.some(b=>'customId' in b&&b.customId==='nyvox:ticket:claim:'+t.id)));
    const details=original?.components[1];
    if(original&&details?.type===ComponentType.Container)await original.edit({components:[embedContainer(ticketView(updated)),details.toJSON(),controls(updated)],allowedMentions:noMentions});
   }catch{/* /ticket status always reads the database */}
   await ch.send(containerPayload([embed('Atendimento atualizado',description+'\n**Alterado por:** '+mention(m.id))])).catch(()=>{});
   await i.editReply(containerPayload([embed('Atendimento atualizado',description)]));
  }finally{busy.delete(key);}
  return;
 }
 if(sub==='status'){
  const t=store.byChannel(i.guild.id,i.channelId);
  if(!t)throw new RuleError('Este é o canal de abertura, não um atendimento individual. Use /ticket painel para publicar o menu ou selecione um assunto no painel para abrir um ticket.');
  const ch=await getChannel(i.guild,i.channelId);
  if(ch?.type!==ChannelType.GuildText||!ch.permissionsFor(m)?.has(P.ViewChannel))throw new RuleError('Sem acesso ao atendimento.');
  ticketActor(t,m.id,staff(m,t.role),'status');
  await i.editReply(containerPayload([ticketView(t)]));return;
 }
 throw new RuleError('Comando inválido.');
}
export async function ticketInteraction(i:Interaction,store:TicketStore,logs?:StaffLogs){
 const slash=i.isChatInputCommand()&&i.commandName==='ticket';
 if(!slash&&!(i.isButton()||i.isStringSelectMenu()||i.isModalSubmit()))return false;
 if(!slash&&(!('customId' in i)||!i.customId.startsWith('nyvox:ticket:')))return false;
 try{
  if(i.isChatInputCommand()){await ticketCommand(i,store,logs);return true;}
  if(i.isStringSelectMenu()&&i.customId==='nyvox:ticket:open'){
   const cfg=i.guildId?store.config(i.guildId):undefined,topic=i.values[0];
   if(!cfg||i.message.id!==cfg.message||i.channelId!==cfg.panel||!ticketPanelTopic(topic)||i.user.bot)throw new RuleError('Painel inválido ou desatualizado.');
   const modal=new ModalBuilder().setTitle(topic==='parceria'?'Solicitar parceria':'Abrir atendimento').setCustomId('nyvox:ticket:form:'+topic+':'+cfg.message).addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('motivo').setLabel(topic==='parceria'?'Descreva sua proposta de parceria':'Como podemos ajudar?').setStyle(TextInputStyle.Paragraph).setRequired(true).setMinLength(5).setMaxLength(500)));
   await i.showModal(modal);return true;
  }
  if((i.isButton()||i.isModalSubmit())&&!i.guildId&&/^nyvox:ticket:(?:rate|rating):/.test(i.customId)){
   const parts=i.customId.split(':');
   if(parts.length!==5||i.user.bot||!/^\d{17,20}$/.test(parts[3])||!/^\d{17,20}$/.test(parts[4]))throw new RuleError('Avaliação inválida.');
   const [, ,action,guild,id]=parts;
   if(i.isButton()&&action==='rate'){store.ratingTarget(guild,id,i.user.id);await i.showModal(ticketRatingModal(guild,id));return true;}
   if(!i.isModalSubmit()||action!=='rating')throw new RuleError('Avaliação inválida.');
   const raw=i.fields.getTextInputValue('nota').trim(),comment=i.fields.getTextInputValue('comentario').trim();
   if(!/^[1-5]$/.test(raw))throw new RuleError('Escolha uma nota de 1 a 5. Clique em Avaliar atendimento para tentar novamente.');
   await i.deferReply();
   const t=store.rateTicket(guild,id,i.user.id,Number(raw),comment);
   await i.editReply({content:'💜 Obrigado! Sua avaliação foi registrada.',allowedMentions:noMentions});
   const g=i.client.guilds.cache.get(guild);if(g)void logs?.ticket(g,t,'avaliado',Number(raw),comment);
   return true;
  }
  if(i.isModalSubmit()){
   const parts=i.customId.split(':');
   if(parts.length!==5||parts[2]!=='form')throw new RuleError('Formulário inválido.');
   await openTicket(i,store,parts[3],parts[4],logs);return true;
  }
  if(!i.isButton())throw new RuleError('Ação inválida.');
  const [, ,action,id,actor,...rest]=i.customId.split(':');
  if(rest.length||!id||!['claim','close','confirm','cancel'].includes(action))throw new RuleError('Ação inválida.');
  if(action==='cancel'||action==='confirm'){
   if(actor!==i.user.id)throw new RuleError('Confirmação pertence a outro usuário.');
   if(action==='cancel'){await i.update({content:'Encerramento cancelado.',embeds:[],components:[]});return true;}
  }
  await i.deferReply({flags:MessageFlags.Ephemeral});
  const {t,ch,isStaff}=await scoped(i,store,id);
  ticketActor(t,i.user.id,isStaff,action==='claim'?'claim':'close');
  const key='ticket:'+t.guild+':'+t.id;
  if(busy.has(key))throw new RuleError('Atendimento em processamento.');
  busy.add(key);
  try{
   const current=store.get(t.guild,t.id);
   if(!current||current.status!=='open')throw new RuleError('Atendimento já encerrado.');
   if(action==='claim'){
    const updated=store.claim(t.guild,t.id,i.user.id);
    void logs?.ticket(ch.guild,updated,'assumido');
    if(i.message.author.id===i.client.user.id){
     if(i.message.flags.has(MessageFlags.IsComponentsV2)){
      const details=i.message.components[1];
      if(details?.type===ComponentType.Container)await i.message.edit({components:[embedContainer(ticketView(updated)),details.toJSON(),controls(updated)],allowedMentions:noMentions}).catch(()=>{});
     }else{
      // Migrate any legacy ticket message to Components V2 instead of perpetuating embeds.
      const migrated=containerPayload([ticketView(updated),...i.message.embeds.slice(1).map(e=>e.toJSON())],[controls(updated)]);
      await i.message.edit({...migrated,content:null,embeds:[]}).catch(()=>{});
     }
    }
    await ch.send(containerPayload([embed('🙋 Atendimento assumido',mention(i.user.id)+' está cuidando deste atendimento.')])).catch(()=>{});
    await i.editReply('✅ Você assumiu este atendimento.');
   }else{
    if(!ch.deletable)throw new RuleError('O Nyvox precisa da permissão Gerenciar canais neste ticket.');
    await i.editReply('🔒 Encerrando e excluindo o ticket...').catch(()=>{});
    const closed=await deleteTicketChannel(store,t,ch,i.user.id);
    void logs?.ticket(ch.guild,closed,'encerrado');
    await sendTicketRating(ch.guild,closed);
   }
  }finally{busy.delete(key);}
  return true;
 }catch(e){
  if(!(e instanceof RuleError))console.error('Tickets:',e instanceof Error?e.name:'Erro');
  const msg=e instanceof RuleError?e.message:'Não foi possível concluir. Confira as permissões do Nyvox e tente novamente. Se um canal já foi criado, use /ticket status.';
  if('editReply' in i&&'deferred' in i&&(i.deferred||i.replied))await i.editReply({content:msg,components:[],allowedMentions:noMentions}).catch(()=>{});
  else if('reply' in i)await i.reply({content:msg,...(i.guildId?{flags:MessageFlags.Ephemeral as const}:{}),allowedMentions:noMentions}).catch(()=>{});
  return true;
 }
}

/** Only delete a registered ticket whose immutable channel ID, guild, category and topic match. */
export async function deleteTicketChannel(store:TicketStore,t:Ticket,ch:{id:string;guild:{id:string};parentId:string|null;topic:string|null;delete:(reason?:string)=>Promise<unknown>},actor:string){
 const current=store.get(t.guild,t.id);
 if(!current||current.status!=='open'||current.channel!==ch.id||ch.guild.id!==t.guild||ch.parentId!==current.category||ch.topic!==marker(t.id))throw new RuleError('Canal não corresponde ao ticket registrado. Exclusão cancelada.');
 try{await ch.delete('Nyvox: atendimento encerrado');}catch(e){if(!unknownChannel(e))throw e;}
 return store.finish(t.guild,t.id,actor);
}

async function publishTicketPanel(g:Guild,panel:TextChannel,prev:import('discord.js').Message|null,store:TicketStore){
 const me=g.members.me??await g.members.fetchMe();
 const raw=store.banner(g.id),format=raw?ticketImageFormat(raw):undefined;
 if(raw&&!panel.permissionsFor(me)?.has(P.AttachFiles))throw new RuleError('Conceda ao Nyvox Anexar arquivos no canal do painel.');
 const payload=ticketPanel(g.name,g.iconURL({size:128})??g.client.user.displayAvatarURL({size:128}),false,raw&&format?{name:'ticket-nyvox.'+format,attachment:raw}:undefined);
 if(prev){
  // Migrate a known bot-authored message from embeds to Components V2.
  return prev.edit({...payload,content:null,embeds:[],attachments:[]});
 }
 return panel.send(payload);
}

/** Provisiona a central usando IDs explícitos. Publica e persiste antes de remover a mensagem anterior. */
export async function provisionTicketPanel(client:import('discord.js').Client,store:TicketStore,guildId:string,roleId:string,categoryId:string,panelId:string){
 const g=client.guilds.cache.get(guildId);if(!g)throw new RuleError('Servidor configurado não está disponível.');
 const key='setup:'+g.id;if(busy.has(key))throw new RuleError('Configuração de tickets em andamento.');busy.add(key);
 try{
  const me=await verifyBot(g,roleId),[role,category,panel]=await Promise.all([
   g.roles.fetch(roleId,{force:true}),getChannel(g,categoryId),getChannel(g,panelId)
  ]);
  if(!role||role.id===g.id||role.managed)throw new RuleError('Cargo Suporte inválido.');
  if(category?.type!==ChannelType.GuildCategory)throw new RuleError('Categoria privada de Tickets inválida.');
  if(panel?.type!==ChannelType.GuildText||store.byChannel(g.id,panel.id))throw new RuleError('Canal público do painel de Tickets inválido.');
  if(!panel.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory]))throw new RuleError('Nyvox sem acesso ao canal do painel de Tickets.');
  if(!category.permissionsFor(me)?.has([P.ViewChannel,P.ManageChannels,P.ManageRoles]))throw new RuleError('Nyvox sem permissão na categoria privada de Tickets.');
  const old=store.config(g.id);
  const history=await panel.messages.fetch({limit:100});
  const matches=[...history.values()].filter(msg=>msg.author.id===client.user?.id&&JSON.stringify(msg.components.map(x=>x.toJSON())).includes('nyvox:ticket:open')).sort((a,b)=>a.createdTimestamp-b.createdTimestamp);
  const previous=old?.panel===panel.id?await panel.messages.fetch(old.message).catch(()=>null):null;
  const canonical=previous?.author.id===client.user?.id?previous:matches[0]??null;
  const legacy=await panel.messages.fetch('1581935353286365305').catch(()=>null);
  if(!store.banner(g.id)&&legacy&&legacy.author.id===client.user?.id){
   const image=legacy.attachments.find(a=>/\.(?:png|jpe?g|gif|webp)$/i.test(a.name??''));
   if(image){const restored=await downloadTicketImage(image);store.saveBanner(g.id,restored.attachment);}
  }
  const message=await publishTicketPanel(g,panel,canonical,store);
  const next={guild:g.id,role:roleId,category:categoryId,panel:panelId,message:message.id};
  store.configure(next);
  const duplicates=matches.filter(msg=>msg.id!==message.id);
  for(const duplicate of duplicates)await duplicate.delete().catch(()=>{});
  if(legacy&&legacy.id!==message.id&&legacy.author.id===client.user?.id&&JSON.stringify(legacy.components.map(x=>x.toJSON())).includes('nyvox:ticket:open'))await legacy.delete().catch(()=>{});
  return {messageId:message.id,oldRemoved:duplicates.length>0};
 }finally{busy.delete(key);}
}

export async function refreshTicketPanels(client:import('discord.js').Client,store:TicketStore){
 let updated=0,failed=0;
 if(!client.isReady())return {updated,failed};
 for(const config of store.configs()){
  const g=client.guilds.cache.get(config.guild);if(!g)continue;
  try{
   const ch=await getChannel(g,config.panel);if(ch?.type!==ChannelType.GuildText)continue;
   const me=await g.members.fetchMe();
   if(!ch.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory]))continue;
   const prev=await ch.messages.fetch(config.message).catch(error=>{
    if(error&&typeof error==='object'&&'code' in error&&Number(error.code)===10008)return null;
    throw error;
   });
   if(prev&&prev.author.id!==client.user?.id)continue;
   const history=await ch.messages.fetch({limit:100});
   const matches=[...history.values()].filter(message=>message.author.id===client.user?.id&&JSON.stringify(message.components.map(x=>x.toJSON())).includes('nyvox:ticket:open')).sort((a,b)=>a.createdTimestamp-b.createdTimestamp);
   const canonical=prev??matches[0]??null;
   const msg=await publishTicketPanel(g,ch,canonical,store);
   store.configure({...config,message:msg.id});
   for(const duplicate of matches)if(duplicate.id!==msg.id)await duplicate.delete().catch(()=>{});
   updated++;
   console.log('Nyvox: painel de tickets atualizado em '+g.id+'.');
  }catch(error){
   failed++;
   console.warn('Nyvox: não foi possível atualizar o painel de tickets ('+(error instanceof Error?error.name:'falha')+').');
  }
 }
 return {updated,failed};
}
