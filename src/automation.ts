import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { privateTextPanel } from './container-view.ts';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, ModalBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle, PermissionFlagsBits } from 'discord.js';
import type { ButtonInteraction, StringSelectMenuInteraction, ModalSubmitInteraction, Message, GuildMember } from 'discord.js';
import { panelHeader, panelText, panelSeparator } from './panel-style.ts';
import { RuleError } from './economy.ts';

type Trigger = 'member_join' | 'message_contains';
type Action = 'add_role' | 'welcome_message' | 'keyword_reply';
type Rule = { id:string; guild_id:string; owner_id:string; trigger:Trigger; action:Action; config:Record<string,string>; enabled:number; created_at:number };
let DB_PATH=process.env.DATABASE_PATH?.trim() || '/app/data/bot.sqlite';
try{mkdirSync(dirname(DB_PATH),{recursive:true});}catch(error){const code=error&&typeof error==='object'&&'code' in error?String(error.code):'';if(process.env.DATABASE_PATH||code!=='EACCES')throw error;DB_PATH='./data/bot.sqlite';mkdirSync(dirname(DB_PATH),{recursive:true});}
const db=new DatabaseSync(DB_PATH);
db.exec(`CREATE TABLE IF NOT EXISTS automation_rules (
 id TEXT PRIMARY KEY, guild_id TEXT NOT NULL, owner_id TEXT NOT NULL,
 trigger TEXT NOT NULL, action TEXT NOT NULL, config_json TEXT NOT NULL,
 enabled INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
)`);
const getRule=(id:string,guild:string)=>db.prepare('SELECT id,guild_id,owner_id,trigger,action,config_json,enabled,created_at FROM automation_rules WHERE id=? AND guild_id=?').get(id,guild) as (Omit<Rule,'config'> & {config_json:string})|undefined;
const rulesFor=(guild:string)=>db.prepare('SELECT id,guild_id,owner_id,trigger,action,config_json,enabled,created_at FROM automation_rules WHERE guild_id=? ORDER BY created_at DESC LIMIT 20').all(guild) as Array<Omit<Rule,'config'>&{config_json:string}>;
const buttons=()=>new ActionRowBuilder<ButtonBuilder>().addComponents(
 new ButtonBuilder().setCustomId('nyvox:automation:create').setLabel('Criar automação').setStyle(ButtonStyle.Primary),
 new ButtonBuilder().setCustomId('nyvox:automation:list').setLabel('Minhas automações').setStyle(ButtonStyle.Secondary),
 new ButtonBuilder().setCustomId('nyvox:automation:examples').setLabel('Exemplos').setStyle(ButtonStyle.Secondary)
);
export function automationPanel(allowBanner=true,customBanner?:{name:string;attachment:Buffer}){
 const {container,files}=panelHeader('automation','Automation Builder',undefined,allowBanner,customBanner);
 container.addTextDisplayComponents(panelText('Monte automações para seu servidor sem IA e sem escrever código.')).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('**Gatilhos:** membro entrou ou mensagem contém palavra.\n**Ações:** adicionar cargo, enviar boas-vindas ou responder palavra-chave.\n**Controle:** revise, ative, desative e remova suas regras.')).addActionRowComponents(buttons());
 return {components:[container],files,flags:MessageFlags.IsComponentsV2 as const,allowedMentions:{parse:[] as []}};
}
const triggerMenu=(actor:string)=>new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId('nyvox:automation:trigger:'+actor).setPlaceholder('Quando a automação deve acontecer?').addOptions(
 {label:'Quando alguém entrar',value:'member_join',description:'Executar quando um membro entrar no servidor.'},
 {label:'Quando uma mensagem tiver uma palavra',value:'message_contains',description:'Detectar uma palavra ou frase em mensagens.'}
));
const actionMenu=(actor:string,trigger:Trigger)=>new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId('nyvox:automation:action:'+actor+':'+trigger).setPlaceholder('O que o Nyvox deve fazer?').addOptions(
 ...(trigger==='member_join'?[{label:'Adicionar cargo',value:'add_role',description:'Dar um cargo ao novo membro.'},{label:'Enviar boas-vindas',value:'welcome_message',description:'Enviar uma mensagem em um canal.'}]:[{label:'Responder à palavra',value:'keyword_reply',description:'Responder quando a mensagem corresponder.'}])
));
function configModal(actor:string,guild:string,trigger:Trigger,action:Action){
 const modal=new ModalBuilder().setCustomId('nyvox:automation:save:'+actor+':'+guild+':'+trigger+':'+action).setTitle('Configurar automação');
 const field=(id:string,label:string,placeholder:string,style=TextInputStyle.Short,required=true)=>new TextInputBuilder().setCustomId(id).setLabel(label).setPlaceholder(placeholder).setStyle(style).setRequired(required).setMaxLength(style===TextInputStyle.Paragraph?900:100);
 if(action==='add_role')modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(field('role','ID do cargo','Cole o ID do cargo do servidor.')));
 if(action==='welcome_message')modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(field('channel','ID do canal','Cole o ID do canal.')),new ActionRowBuilder<TextInputBuilder>().addComponents(field('message','Mensagem de boas-vindas','Use {user} para mencionar a pessoa.',TextInputStyle.Paragraph)));
 if(action==='keyword_reply')modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(field('keyword','Palavra ou frase','Ex.: suporte')),new ActionRowBuilder<TextInputBuilder>().addComponents(field('response','Resposta do Nyvox','Texto enviado quando encontrar a palavra.',TextInputStyle.Paragraph)));
 return modal;
}
function listPayload(guild:string,actor:string){
 const rows=rulesFor(guild);
 if(!rows.length)return privateTextPanel({content:'## Suas automações\nNenhuma automação criada ainda.'});
 const lines=rows.map((r,n)=>{let cfg:Record<string,string>={};try{cfg=JSON.parse(r.config_json)}catch{};const label=r.trigger==='member_join'?'Membro entrou':'Mensagem contém palavra';const action=r.action==='add_role'?'Adicionar cargo':r.action==='welcome_message'?'Enviar boas-vindas':'Responder palavra-chave';return '**'+(n+1)+'. '+label+' → '+action+'** '+(r.enabled?'🟢 Ativa':'⏸️ Pausada')+'\n-# ID: '+r.id+(cfg.keyword?' · Palavra: '+cfg.keyword:'');});
 const select=new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId('nyvox:automation:manage:'+actor).setPlaceholder('Selecione uma automação para gerenciar').addOptions(rows.slice(0,25).map(r=>({label:(r.trigger==='member_join'?'Entrada':'Palavra-chave')+' · '+r.action,value:r.id,description:r.enabled?'Ativa':'Pausada'}))));
 return privateTextPanel({content:'## Automações do servidor\n'+lines.join('\n\n')+'\n\nSelecione uma regra para ativar, pausar ou excluir.',components:[select]});
}
function hasManager(i:ButtonInteraction|StringSelectMenuInteraction|ModalSubmitInteraction){
 return i.inGuild() && (i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)===true || i.guild?.ownerId===i.user.id);
}
function safeText(s:string,max=900){return s.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,max);}
export async function automationInteraction(i:ButtonInteraction|StringSelectMenuInteraction|ModalSubmitInteraction){
 if(!i.customId.startsWith('nyvox:automation:'))return false;
 try{
  if(!i.inGuild())throw new RuleError('Use o Automation Builder dentro de um servidor.');
  if(!hasManager(i))throw new RuleError('Você precisa de Gerenciar servidor para configurar automações.');
  const p=i.customId.split(':');const action=p[2],actor=p[3];
  if(i.isButton()&&!actor){
   if(action==='create'){await i.reply(privateTextPanel({content:'## Nova automação\nEscolha o evento que iniciará a regra.',components:[triggerMenu(i.user.id)]}));return true;}
   if(action==='list'){await i.reply(listPayload(i.guildId,i.user.id));return true;}
   if(action==='examples'){await i.reply(privateTextPanel({content:'## Exemplos sem IA\n**Boas-vindas:** membro entra → enviar mensagem no canal escolhido.\n**Cargo automático:** membro entra → adicionar cargo configurado.\n**Resposta automática:** mensagem contém “suporte” → responder com as instruções.\n\nAs regras são executadas pelo próprio Nyvox; não são comandos gerados.'}));return true;}
  }
  if(i.isStringSelectMenu()&&action==='trigger'&&actor===i.user.id&&i.values.length===1){
   const trigger=i.values[0];if(trigger!=='member_join'&&trigger!=='message_contains')throw new RuleError('Gatilho inválido.');
   const panel=privateTextPanel({content:'## Escolha a ação\n'+(trigger==='member_join'?'O que deve acontecer quando alguém entrar?':'Qual resposta deve ser enviada?'),components:[actionMenu(i.user.id,trigger)]});await i.update({components:panel.components,flags:MessageFlags.IsComponentsV2,allowedMentions:{parse:[]}});return true;
  }
  if(i.isStringSelectMenu()&&action==='action'&&actor===i.user.id&&i.values.length===1){
   const trigger=p[4];const selected=i.values[0];
   if((trigger==='member_join'&&selected!=='add_role'&&selected!=='welcome_message')||(trigger==='message_contains'&&selected!=='keyword_reply'))throw new RuleError('Ação incompatível com o gatilho.');
   await i.showModal(configModal(i.user.id,i.guildId,trigger as Trigger,selected as Action));return true;
  }
  if(i.isModalSubmit()&&action==='save'&&actor===i.user.id&&p[4]===i.guildId){
   const guild=i.guild;if(!guild)throw new RuleError('Servidor não encontrado.');
   const trigger=p[5] as Trigger, selected=p[6] as Action;
   let config:Record<string,string>={};
   if(selected==='add_role'){
    const role=safeText(i.fields.getTextInputValue('role'),30);if(!/^\d{17,20}$/.test(role))throw new RuleError('Informe um ID de cargo válido.');const target=await guild.roles.fetch(role).catch(()=>null);if(!target||target.id===i.guildId||target.managed)throw new RuleError('Cargo não encontrado ou não pode ser atribuído.');const me=await guild.members.fetchMe();if(!me.permissions.has(PermissionFlagsBits.ManageRoles)||target.position>=me.roles.highest.position)throw new RuleError('O Nyvox precisa de Gerenciar cargos e ter hierarquia acima do cargo escolhido.');config={role};
   }else if(selected==='welcome_message'){
    const channel=safeText(i.fields.getTextInputValue('channel'),30),message=safeText(i.fields.getTextInputValue('message'));if(!/^\d{17,20}$/.test(channel)||!message)throw new RuleError('Informe um canal e uma mensagem válidos.');const target=await guild.channels.fetch(channel).catch(()=>null);if(!target||!target.isTextBased()||!('send' in target))throw new RuleError('Canal de texto não encontrado.');const me=await i.guild.members.fetchMe();if(!target.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages]))throw new RuleError('O Nyvox não pode enviar mensagens nesse canal.');config={channel,message};
   }else if(selected==='keyword_reply'){
    const keyword=safeText(i.fields.getTextInputValue('keyword'),60).toLocaleLowerCase('pt-BR'),response=safeText(i.fields.getTextInputValue('response'));if(keyword.length<2||!response)throw new RuleError('Informe uma palavra com pelo menos 2 caracteres e uma resposta.');config={keyword,response};
   }else throw new RuleError('Ação inválida.');
   const count=(db.prepare('SELECT COUNT(*) AS n FROM automation_rules WHERE guild_id=?').get(i.guildId) as {n:number}).n;if(count>=30)throw new RuleError('Limite de 30 automações por servidor atingido.');
   const id=randomUUID().slice(0,8);db.prepare('INSERT INTO automation_rules(id,guild_id,owner_id,trigger,action,config_json,enabled,created_at) VALUES(?,?,?,?,?,?,1,?)').run(id,i.guildId,i.user.id,trigger,selected,JSON.stringify(config),Date.now());
   await i.reply(privateTextPanel({content:'## Automação criada\n'+(trigger==='member_join'?'**Gatilho:** membro entrou':'**Gatilho:** mensagem contém palavra')+'\n**Ação:** '+(selected==='add_role'?'adicionar cargo':selected==='welcome_message'?'enviar boas-vindas':'responder palavra-chave')+'\n**Status:** 🟢 Ativa\n\nA regra foi salva no banco do Nyvox e já pode ser executada.'}));return true;
  }
  if(i.isStringSelectMenu()&&action==='manage'&&actor===i.user.id&&i.values.length===1){
   const id=i.values[0],rule=getRule(id,i.guildId);if(!rule)throw new RuleError('Automação não encontrada.');const cfg=JSON.parse(rule.config_json) as Record<string,string>;
   const controls=new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:automation:toggle:'+i.user.id+':'+id).setLabel(rule.enabled?'Pausar':'Ativar').setStyle(ButtonStyle.Secondary),new ButtonBuilder().setCustomId('nyvox:automation:delete:'+i.user.id+':'+id).setLabel('Excluir').setStyle(ButtonStyle.Danger));
   const panel=privateTextPanel({content:'## Gerenciar automação\n**Gatilho:** '+rule.trigger+'\n**Ação:** '+rule.action+'\n**Configuração:** '+Object.entries(cfg).map(([k,v])=>k+': '+v.slice(0,100)).join(' · ')+'\n**Status:** '+(rule.enabled?'Ativa':'Pausada'),components:[controls]});await i.update({components:panel.components,flags:MessageFlags.IsComponentsV2,allowedMentions:{parse:[]}});return true;
  }
  if(i.isButton()&&(action==='toggle'||action==='delete')&&actor===i.user.id&&p[4]){
   const rule=getRule(p[4],i.guildId);if(!rule)throw new RuleError('Automação não encontrada.');
   if(action==='delete'){db.prepare('DELETE FROM automation_rules WHERE id=? AND guild_id=?').run(rule.id,i.guildId);const panel=privateTextPanel({content:'Automação excluída.'});await i.update({components:panel.components,flags:MessageFlags.IsComponentsV2,allowedMentions:{parse:[]}});}
   else{db.prepare('UPDATE automation_rules SET enabled=? WHERE id=? AND guild_id=?').run(rule.enabled?0:1,rule.id,i.guildId);const panel=privateTextPanel({content:rule.enabled?'Automação pausada.':'Automação ativada.'});await i.update({components:panel.components,flags:MessageFlags.IsComponentsV2,allowedMentions:{parse:[]}});}
   return true;
  }
  throw new RuleError('Ação inválida ou sessão diferente do usuário.');
 }catch(e){
  const content=e instanceof RuleError?e.message:'Não foi possível processar a automação.';
  if(i.deferred||i.replied)await i.followUp({content,flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}}).catch(()=>{});
  else await i.reply({content,flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}}).catch(()=>{});
 }
 return true;
}
export async function automationMemberJoin(member:GuildMember){
 const rows=rulesFor(member.guild.id).filter(r=>r.enabled&&r.trigger==='member_join');
 for(const row of rows){let c:Record<string,string>;try{c=JSON.parse(row.config_json)}catch{continue;}
  try{
   if(row.action==='add_role'&&/^\d{17,20}$/.test(c.role??'')){const role=await member.guild.roles.fetch(c.role);const me=await member.guild.members.fetchMe();if(role&&!role.managed&&me.permissions.has(PermissionFlagsBits.ManageRoles)&&role.position<me.roles.highest.position)await member.roles.add(role,'Automation Builder: regra de entrada');}
   if(row.action==='welcome_message'&&/^\d{17,20}$/.test(c.channel??'')){const channel=await member.guild.channels.fetch(c.channel);if(channel?.isTextBased()&&'send' in channel)await channel.send({content:(c.message??'').replaceAll('{user}', '<@'+member.id+'>').slice(0,1800),allowedMentions:{users:[member.id]}});}
  }catch(error){console.warn('[Automation Builder] Falha ao executar regra de entrada:',error instanceof Error?error.name:'erro');}
 }
}
const replyCooldown=new Map<string,number>();
export async function automationMessage(message:Message){
 if(!message.inGuild()||message.author.bot)return;
 const rows=rulesFor(message.guildId).filter(r=>r.enabled&&r.trigger==='message_contains'&&r.action==='keyword_reply');
 for(const row of rows){let c:Record<string,string>;try{c=JSON.parse(row.config_json)}catch{continue;}const keyword=(c.keyword??'').toLocaleLowerCase('pt-BR');if(keyword&&message.content.toLocaleLowerCase('pt-BR').includes(keyword)){
  try{if(message.channel.isSendable())await message.channel.send({content:(c.response??'').slice(0,1800),allowedMentions:{parse:[]}});}catch(error){console.warn('[Automation Builder] Falha ao responder palavra-chave:',error instanceof Error?error.name:'erro');}
 }}
}
