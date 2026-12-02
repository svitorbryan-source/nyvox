import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelType,MessageFlags,PermissionFlagsBits as P,OverwriteType,SlashCommandBuilder,StringSelectMenuBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,escapeMarkdown} from 'discord.js';
import type {Interaction,ChatInputCommandInteraction,Guild,TextChannel,GuildMember,ButtonInteraction,Message} from 'discord.js';
import {TOPICS,topicFor,ticketActor} from './ticket-store.ts';
import type {TicketStore,Ticket,TicketConfig} from './ticket-store.ts';
import {RuleError} from './economy.ts';
import {embed} from './views.ts';
import {publicServiceStatus} from './ticket-diagnostics.ts';
import {aiReady,cancelTicketAI,parseAICommand,safeQuestion} from './ticket-ai.ts';
export const ticketDefinition=new SlashCommandBuilder().setName('ticket').setDescription('Central de atendimento Nyvox').setDMPermission(false)
 .addSubcommand(s=>s.setName('painel').setDescription('Configure o cargo de atendimento e publique o painel neste canal').addRoleOption(o=>o.setName('equipe').setDescription('Cargo autorizado a atender tickets').setRequired(true)))
 .addSubcommand(s=>s.setName('ativos').setDescription('Liste os tickets ativos (equipe)'))
 .addSubcommand(s=>s.setName('status').setDescription('Consulte o status do ticket neste canal'))
 .addSubcommand(s=>s.setName('ia').setDescription('Ative ou desative o assistente virtual neste servidor').addBooleanOption(o=>o.setName('ativar').setDescription('Ativar IA de suporte').setRequired(true)))
 .addSubcommand(s=>s.setName('anexos').setDescription('Autorize ou desautorize enviar seus anexos à IA neste ticket').addBooleanOption(o=>o.setName('ativar').setDescription('Autorizar envio dos próximos anexos à Groq').setRequired(true)))
 .addSubcommand(s=>s.setName('conhecimento').setDescription('Gerencie informações públicas oficiais usadas pela IA').addStringOption(o=>o.setName('acao').setDescription('Operação').setRequired(true).addChoices({name:'Consultar',value:'ver'},{name:'Atualizar',value:'editar'},{name:'Limpar',value:'limpar'})).addStringOption(o=>o.setName('texto').setDescription('Informações públicas, sem credenciais ou dados pessoais').setMaxLength(2500)))
 .addSubcommand(s=>s.setName('diagnostico').setDescription('Verifique a configuração da IA e serviços públicos'));
const color=0x8b5cf6;
const mention=(id:string)=>'<@'+id+'>';
const channelMention=(id:string)=>'<#'+id+'>';
const privatePermissions=[P.ViewChannel,P.SendMessages,P.ReadMessageHistory,P.AttachFiles,P.EmbedLinks];
const requiredBot=[...privatePermissions,P.ManageChannels,P.ManageRoles];
const noMentions={parse:[] as []};
const marker=(id:string)=>'nyvox-ticket:'+id;
const busy=new Set<string>();
export function ticketPanel(ai=false){
 return {embeds:[embed('🎫 ┃ Central de Atendimento','Precisa de ajuda? Abra um atendimento privado com nossa equipe.\n\n'+TOPICS.map(t=>t.emoji+' **'+t.name+'**\n'+t.description).join('\n\n')+(ai?'\n\n🤖 **Assistente de IA:** tire dúvidas gerais, mesmo fora do servidor. Ao escolher esta opção, você autoriza o envio das perguntas à Groq, contexto temporário da conversa e pesquisas públicas via seu provedor de busca. Anexos exigem autorização separada com /ticket anexos; não envie dados sensíveis. A IA usa nomes de canais públicos, sem ler mensagens de outros canais. Se preferir, escolha Suporte humano. Não envie dados pessoais. A equipe pode assumir a qualquer momento.':'')+'\n\n**Como funciona**\nSelecione o assunto, descreva o motivo e aguarde o atendimento. Você pode ter um ticket ativo por vez.\n\nNão envie senhas, tokens ou dados de pagamento. Ao encerrar, o canal e as mensagens serão excluídos definitivamente.').setColor(color).setFooter({text:'Nyvox • Atendimento'})],components:[new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId('nyvox:ticket:open').setPlaceholder('Selecione o assunto do atendimento').addOptions(...(ai?[{label:'Suporte geral • IA',value:'suporte_ia',emoji:'🤖',description:'Dúvidas gerais • envio de perguntas à Groq'}]:[]),...TOPICS.map(t=>({label:ai&&t.id==='suporte'?'Suporte humano':t.name,value:t.id,emoji:t.emoji,description:t.description}))))],allowedMentions:noMentions};
}
export function ticketOverwrites(g:string,bot:string,role:string,owner?:string):{id:string;type:OverwriteType;allow?:bigint[];deny?:bigint[]}[]{
 if(g===role||bot===owner)throw new RuleError('Cargo ou solicitante inválido.');
 return [{id:g,type:OverwriteType.Role,deny:[P.ViewChannel]},{id:role,type:OverwriteType.Role,allow:privatePermissions},{id:bot,type:OverwriteType.Member,allow:requiredBot},...(owner?[{id:owner,type:OverwriteType.Member,allow:privatePermissions}]:[])];
}
function ticketView(t:Ticket){
 const topic=topicFor(t.topic);
 return embed('🎫 ┃ Atendimento #'+t.id.slice(-6),'**Assunto:** '+(topic?.name??'Atendimento')+'\n**Solicitante:** '+mention(t.owner)+'\n**Status:** '+(t.status==='closed'?'🔒 Encerrado':t.claimed?'🟣 Em atendimento':'🟢 Aguardando equipe')+'\n**Responsável:** '+(t.claimed?mention(t.claimed):'Ainda não atribuído')+'\n\nEnvie os detalhes neste canal. Não compartilhe credenciais ou informações financeiras sensíveis.').setColor(t.status==='closed'?0x747f8d:color).setFooter({text:'Nyvox • Atendimento privado'});
}
function controls(t:Ticket,ai=false,consented=false){
 return new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:ticket:claim:'+t.id).setLabel(t.claimed?'Assumido':'Assumir').setEmoji('🙋').setStyle(ButtonStyle.Primary).setDisabled(Boolean(t.claimed)||t.status!=='open'),new ButtonBuilder().setCustomId('nyvox:ticket:close:'+t.id).setLabel('Encerrar').setEmoji('🔒').setStyle(ButtonStyle.Danger).setDisabled(t.status!=='open'),...(ai&&t.status==='open'&&!t.claimed&&t.topic==='suporte'?[new ButtonBuilder().setCustomId('nyvox:ticket:'+(consented?'human':'ai')+':'+t.id).setLabel(consented?'Falar com equipe':'Ativar assistente IA').setEmoji(consented?'🙋':'🤖').setStyle(ButtonStyle.Secondary)]:[]));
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
  const msg=prev?.author.id===me.id?await prev.edit(ticketPanel(store.aiEnabled(g.id)&&aiReady())):await panel.send(ticketPanel(store.aiEnabled(g.id)&&aiReady()));
  store.configure({guild:g.id,role:role.id,category:cat.id,panel:panel.id,message:msg.id});
  await i.editReply({content:'✅ Painel publicado em '+channelMention(panel.id)+'. Categoria privada: **'+escapeMarkdown(cat.name)+'**. Equipe: <@&'+role.id+'>. Administradores do Discord também podem acessar.',allowedMentions:noMentions});
 }finally{busy.delete(key);}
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
async function openTicket(i:import('discord.js').ModalSubmitInteraction,store:TicketStore,topic:string,panelId:string){
 if(!i.guild||i.user.bot)throw new RuleError('Use o painel em um servidor.');
 const g=i.guild,key='user:'+g.id+':'+i.user.id;
 if(busy.has(key))throw new RuleError('Seu atendimento já está sendo processado.');
 busy.add(key);
 try{
  await i.deferReply({flags:MessageFlags.Ephemeral});
  const config=store.config(g.id);
  const wantsAI=topic==='suporte_ia';if(wantsAI){if(!aiReady()||!store.aiEnabled(g.id))throw new RuleError('IA indisponível. Escolha suporte humano.');topic='suporte';}
  if(!config||config.message!==panelId||config.panel!==i.channelId||!topicFor(topic))throw new RuleError('Painel antigo ou inválido. Abra o painel atual.');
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
  const startAI=wantsAI&&store.aiEnabled(g.id)&&aiReady();
  if(startAI)store.consent(g.id,live.id,live.owner,true);
  await ch.send({embeds:[ticketView(live),embed('📩 Motivo informado',escapeMarkdown(body)).setColor(color)],components:[controls(live,startAI,startAI)],allowedMentions:noMentions});
  if(startAI)await ch.send({content:'Olá! Sou a sua IA e vou te ajudar. O que você precisa?',allowedMentions:noMentions});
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
async function ticketCommand(i:ChatInputCommandInteraction,store:TicketStore){
 if(!i.guild||!i.channelId)throw new RuleError('Use em um servidor.');
 const sub=i.options.getSubcommand();
 if(sub==='painel')return setup(i,store);
 if(sub==='anexos'){
  const t=store.byChannel(i.guild.id,i.channelId);
  if(!t)throw new RuleError('Use dentro do seu ticket.');
  const on=i.options.getBoolean('ativar',true);
  store.setAttachments(t.guild,t.id,i.user.id,on);
  if(!on)cancelTicketAI(t.id);
  await i.reply({content:on?'Anexos autorizados neste ticket. Imagens ou textos enviados serão processados pela Groq. Recorte dados pessoais e credenciais; não é possível garantir sua remoção automática. Envie apenas arquivos que você tem direito de compartilhar.':'Envio de anexos desativado.',flags:MessageFlags.Ephemeral});return;
 }
 if(sub==='conhecimento'||sub==='diagnostico'){
  if(!i.memberPermissions?.has(P.ManageGuild))throw new RuleError('Apenas quem pode gerenciar o servidor pode usar este comando.');
  if(sub==='conhecimento'){
   const action=i.options.getString('acao',true);
   if(action==='editar'){
    const body=i.options.getString('texto')?.trim()??'';
    if(!body||body.length>2400||!safeQuestion(body))throw new RuleError('Informe até 2400 caracteres de informações públicas, sem dados pessoais.');
    store.setKnowledge(i.guild.id,safeQuestion(body)!);
   }else if(action==='limpar')store.setKnowledge(i.guild.id,'');
   await i.reply({embeds:[embed('📚 Base de conhecimento pública',store.knowledge(i.guild.id)||'Nenhuma informação adicional cadastrada.')],flags:MessageFlags.Ephemeral,allowedMentions:noMentions});return;
  }
  await i.deferReply({flags:MessageFlags.Ephemeral});
  const results=await Promise.all([publicServiceStatus('biox'),publicServiceStatus('discord')]);
  await i.editReply({embeds:[embed('🧰 Diagnóstico','Chave da IA: '+(aiReady()?'configurada (validade não testada)':'ausente')+'\nIA neste servidor: '+(store.aiEnabled(i.guild.id)?'habilitada':'desabilitada')+'\n'+results.join('\n')+'\nNão verifica contas privadas, permissões da API ou todos os recursos.')],allowedMentions:noMentions});return;
 }
 if(sub==='ia'){
  if(!i.memberPermissions?.has(P.ManageGuild))throw new RuleError('Somente quem pode gerenciar o servidor pode configurar a IA.');
  const on=i.options.getBoolean('ativar',true);
  if(on&&!aiReady())throw new RuleError('O responsável pelo Nyvox precisa configurar GROQ_API_KEY no host.');
  store.setAI(i.guild.id,on);await i.reply({content:on?'✅ IA habilitada. Publique novamente /ticket painel para disponibilizar Suporte geral • IA.':'IA desativada. Todos os atendimentos continuam com a equipe humana.',flags:MessageFlags.Ephemeral});return;
 }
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
  await i.editReply({embeds:[embed('📋 ┃ Fila de atendimento',visible.map(t=>(t.claimed?'🟣':'🟢')+' '+(t.channel?channelMention(t.channel):'Criação pendente')+' · '+(topicFor(t.topic)?.name??'Atendimento')).join('\n')||'Nenhum atendimento ativo visível.').setFooter({text:'Até 20 atendimentos recentes'})],allowedMentions:noMentions});return;
 }
 if(sub==='status'){
  const t=store.byChannel(i.guild.id,i.channelId);
  if(!t)throw new RuleError('Este é o canal de abertura, não um atendimento individual. Use /ticket painel para publicar o menu ou selecione um assunto no painel para abrir um ticket.');
  const ch=await getChannel(i.guild,i.channelId);
  if(ch?.type!==ChannelType.GuildText||!ch.permissionsFor(m)?.has(P.ViewChannel))throw new RuleError('Sem acesso ao atendimento.');
  ticketActor(t,m.id,staff(m,t.role),'status');
  await i.editReply({embeds:[ticketView(t)],allowedMentions:noMentions});return;
 }
 throw new RuleError('Comando inválido.');
}
export async function ticketInteraction(i:Interaction,store:TicketStore){
 const slash=i.isChatInputCommand()&&i.commandName==='ticket';
 if(!slash&&!(i.isButton()||i.isStringSelectMenu()||i.isModalSubmit()))return false;
 if(!slash&&(!('customId' in i)||!i.customId.startsWith('nyvox:ticket:')))return false;
 try{
  if(i.isChatInputCommand()){await ticketCommand(i,store);return true;}
  if(i.isStringSelectMenu()&&i.customId==='nyvox:ticket:open'){
   const cfg=i.guildId?store.config(i.guildId):undefined,topic=i.values[0];
   if(!cfg||i.message.id!==cfg.message||i.channelId!==cfg.panel||!(topicFor(topic)||topic==='suporte_ia'&&aiReady()&&store.aiEnabled(cfg.guild))||i.user.bot)throw new RuleError('Painel inválido ou desatualizado.');
   const modal=new ModalBuilder().setTitle(topic==='suporte_ia'?'Suporte IA • perguntas à Groq':'Abrir atendimento').setCustomId('nyvox:ticket:form:'+topic+':'+cfg.message).addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('motivo').setLabel('Como podemos ajudar?').setStyle(TextInputStyle.Paragraph).setRequired(true).setMinLength(5).setMaxLength(500)));
   await i.showModal(modal);return true;
  }
  if(i.isModalSubmit()){
   const parts=i.customId.split(':');
   if(parts.length!==5||parts[2]!=='form')throw new RuleError('Formulário inválido.');
   await openTicket(i,store,parts[3],parts[4]);return true;
  }
  if(!i.isButton())throw new RuleError('Ação inválida.');
  const [, ,action,id,actor,...rest]=i.customId.split(':');
  if(rest.length||!id||!['claim','close','confirm','cancel','ai','human'].includes(action))throw new RuleError('Ação inválida.');
  if(action==='cancel'||action==='confirm'){
   if(actor!==i.user.id)throw new RuleError('Confirmação pertence a outro usuário.');
   if(action==='cancel'){await i.update({content:'Encerramento cancelado.',embeds:[],components:[]});return true;}
  }
  await i.deferReply({flags:MessageFlags.Ephemeral});
  const {t,ch,isStaff}=await scoped(i,store,id);
  ticketActor(t,i.user.id,isStaff,action==='claim'?'claim':'close');
  if(action==='ai'||action==='human'){
   if(i.user.id!==t.owner)throw new RuleError('Somente o solicitante pode escolher a IA.');
   if(action==='ai'&&!aiReady())throw new RuleError('Assistente indisponível. Aguarde a equipe.');
   store.consent(t.guild,t.id,i.user.id,action==='ai');
   if(action==='human')cancelTicketAI(t.id);
   if(i.message.author.id===i.client.user.id)await i.message.edit({components:[controls(t,store.aiEnabled(t.guild)&&aiReady(),action==='ai')],allowedMentions:noMentions}).catch(()=>{});
   await i.editReply(action==='ai'?'🤖 Assistente ativado. As próximas perguntas de suporte podem ser enviadas à Groq. Não envie dados pessoais.':'🙋 Assistente desativado. Aguarde a equipe humana.');
   if(action==='human')await ch.send({content:'🙋 O solicitante pediu atendimento humano.',allowedMentions:noMentions}).catch(()=>{});
   return true;
  }
  const key='ticket:'+t.guild+':'+t.id;
  if(busy.has(key))throw new RuleError('Atendimento em processamento.');
  busy.add(key);
  try{
   const current=store.get(t.guild,t.id);
   if(!current||current.status!=='open')throw new RuleError('Atendimento já encerrado.');
   if(action==='claim'){
    const updated=store.claim(t.guild,t.id,i.user.id);
    cancelTicketAI(t.id);
    if(i.message.author.id===i.client.user.id)await i.message.edit({embeds:[ticketView(updated),...i.message.embeds.slice(1)],components:[controls(updated)],allowedMentions:noMentions}).catch(()=>{});
    await ch.send({embeds:[embed('🙋 Atendimento assumido','Responsável: '+mention(i.user.id))],allowedMentions:noMentions}).catch(()=>{});
    await i.editReply('✅ Você assumiu este atendimento.');
   }else{
    cancelTicketAI(t.id);
    if(!ch.deletable)throw new RuleError('O Nyvox precisa da permissão Gerenciar canais neste ticket.');
    await i.editReply('🔒 Encerrando e excluindo o ticket...').catch(()=>{});
    await deleteTicketChannel(store,t,ch,i.user.id);
   }
  }finally{busy.delete(key);}
  return true;
 }catch(e){
  if(!(e instanceof RuleError))console.error('Tickets:',e instanceof Error?e.name:'Erro');
  const msg=e instanceof RuleError?e.message:'Não foi possível concluir. Confira as permissões do Nyvox e tente novamente. Se um canal já foi criado, use /ticket status.';
  if('editReply' in i&&'deferred' in i&&(i.deferred||i.replied))await i.editReply({content:msg,components:[],allowedMentions:noMentions}).catch(()=>{});
  else if('reply' in i)await i.reply({content:msg,flags:MessageFlags.Ephemeral,allowedMentions:noMentions}).catch(()=>{});
  return true;
 }
}

/** Prefix commands are intercepted before any ticket content reaches the AI. */
export async function ticketAICommand(m:Message,store:TicketStore){
 const action=parseAICommand(m.content);
 if(!action||!m.inGuild()||m.author.bot||m.webhookId||m.system)return false;
 const send=async(content:string)=>{await m.reply({content,allowedMentions:{parse:[],repliedUser:false}}).catch(()=>{});};
 const t=store.byChannel(m.guildId,m.channelId);
 if(!t||t.status!=='open'){await send('Use este comando dentro de um ticket aberto.');return true;}
 const key='ticket:'+t.guild+':'+t.id;
 if(busy.has(key)){await send('Atendimento em processamento.');return true;}
 busy.add(key);
 try{
  const member=await guildMember(m.guild,m.author.id);
  if(!staff(member,t.role))throw new RuleError('Somente a equipe de atendimento pode controlar a IA.');
  const ch=await getChannel(m.guild,m.channelId);
  if(!ch||ch.type!==ChannelType.GuildText||!ch.permissionsFor(member)?.has(P.ViewChannel)||ch.topic!==marker(t.id))throw new RuleError('Canal de atendimento inválido.');
  const current=store.get(t.guild,t.id);
  if(!current||current.status!=='open')throw new RuleError('Ticket encerrado.');
  if(action==='assumo'){
   if(!current.claimed)store.claim(t.guild,t.id,m.author.id);
   cancelTicketAI(t.id);
   await send('Ok! A equipe assumiu o atendimento. Vou aguardar.');
  }else{
   if(!aiReady())throw new RuleError('Assistente indisponível. Configure GROQ_API_KEY.');
   store.resumeAI(t.guild,t.id);
   await send('Ok! Voltei a atender. Pode enviar sua próxima pergunta.');
  }
  const updated=store.get(t.guild,t.id)!;
  // Best effort refresh of the original bot control message, without reading user history for AI.
  const recent=await ch.messages.fetch({limit:20}).catch(()=>null);
  const control=recent?.find(x=>x.author.id===m.client.user.id&&x.components.some(r=>'components' in r&&r.components.some(c=>'customId' in c&&c.customId==='nyvox:ticket:close:'+t.id)));
  if(control)await control.edit({embeds:[ticketView(updated),...control.embeds.slice(1)],components:[controls(updated,store.aiAllowed(updated)&&aiReady(),store.aiAllowed(updated))],allowedMentions:noMentions}).catch(()=>{});
 }catch(e){await send(e instanceof RuleError?e.message:'Não foi possível alterar o atendimento. Confira as permissões.');}
 finally{busy.delete(key);}
 return true;
}

/** Only delete a registered ticket whose immutable channel ID, guild, category and topic match. */
export async function deleteTicketChannel(store:TicketStore,t:Ticket,ch:{id:string;guild:{id:string};parentId:string|null;topic:string|null;delete:(reason?:string)=>Promise<unknown>},actor:string){
 const current=store.get(t.guild,t.id);
 if(!current||current.status!=='open'||current.channel!==ch.id||ch.guild.id!==t.guild||ch.parentId!==current.category||ch.topic!==marker(t.id))throw new RuleError('Canal não corresponde ao ticket registrado. Exclusão cancelada.');
 try{await ch.delete('Nyvox: atendimento encerrado');}catch(e){if(!unknownChannel(e))throw e;}
 return store.finish(t.guild,t.id,actor);
}
