import {containerPayload,componentText} from './container-view.ts';
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ModalBuilder,TextInputBuilder,TextInputStyle,escapeMarkdown} from 'discord.js';
import {BIOX_URL,USERNAME} from './biox.ts';
import {embed} from './views.ts';
import {RuleError} from './economy.ts';
export function bioxPanel(owner:string,username?:string){
 const row=new ActionRowBuilder<ButtonBuilder>().addComponents(
 new ButtonBuilder().setCustomId('nyvox:biox:start:'+owner+(username?':'+username:'')).setLabel('Vincular conta').setStyle(ButtonStyle.Primary).setEmoji('🔗'),
 new ButtonBuilder().setCustomId('nyvox:biox:confirm:'+owner).setLabel('Confirmar código').setStyle(ButtonStyle.Success),
 new ButtonBuilder().setLabel('Abrir BioX').setStyle(ButtonStyle.Link).setURL(BIOX_URL));
 return {embed:embed('🔗 Conectar BioX',username?'Perfil selecionado: **@'+escapeMarkdown(username)+'**. Clique em Vincular conta para receber seu código em privado.':'Clique em Vincular conta, informe seu username e siga as instruções privadas. Se já adicionou o código à sua bio, clique em Confirmar código.'),row};
}
export function bioxModal(owner:string){
 return new ModalBuilder().setCustomId('nyvox:biox:modal:'+owner).setTitle('Vincular conta BioX').addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('username').setLabel('Seu username na BioX').setStyle(TextInputStyle.Short).setRequired(true).setMinLength(3).setMaxLength(24).setPlaceholder('seunome')));
}
export function bioxAction(customId:string,actor:string){
 const [ns,area,action,owner,username,...rest]=customId.split(':');
 if(ns!=='nyvox'||area!=='biox'||owner!==actor||rest.length||!['start','confirm','modal','copy'].includes(action)||username!==undefined&&(action!=='start'||!USERNAME.test(username)))throw new RuleError('Abra seu próprio painel com .vincular.');
 return {action,username};
}
export function bioxCode(p:{username:string;code:string}){
 return {embeds:[embed('🔗 Código de vinculação','1. Abra seu [perfil BioX]('+BIOX_URL+'/'+p.username+').\n2. Coloque temporariamente este código na sua bio, separado por um espaço:\n`'+p.code+'`\n3. Salve e publique. Depois clique em Confirmar código abaixo.\nO código expira em 10 minutos. Não compartilhe o código por mensagem.')],components:[] as ActionRowBuilder<ButtonBuilder>[]};
}
export function bioxCodePayload(owner:string,p:{username:string;code:string}){
 const result=bioxCode(p);
 result.components.push(new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:biox:copy:'+owner).setLabel('Copiar código').setEmoji('📋').setStyle(ButtonStyle.Secondary),new ButtonBuilder().setCustomId('nyvox:biox:confirm:'+owner).setLabel('Confirmar código').setStyle(ButtonStyle.Success),new ButtonBuilder().setURL(BIOX_URL+'/'+p.username).setLabel('Abrir perfil').setStyle(ButtonStyle.Link)));
 return result;
}
export function bioxSuccess(p:{username:string}){
 return embed('✅ BioX vinculada','Perfil **@'+escapeMarkdown(p.username)+'** conectado. Você pode remover o código da sua bio. Use .biox para abrir seu perfil.');
}

export function bioxCopyCode(description:string|undefined){
 const codes=description?.match(/\bNYVOX-[a-f0-9]{32}\b/g)??[];
 if(codes.length!==1)throw new RuleError('Código indisponível. Gere outro em .vincular.');
 return codes[0];
}

export function bioxCodeView(owner:string,p:{username:string;code:string}){
 const old=bioxCodePayload(owner,p);
 return containerPayload(old.embeds,old.components);
}
export function bioxMessageCode(message:{embeds:readonly {description:string|null}[];components:readonly unknown[]}){
 return bioxCopyCode(message.embeds[0]?.description??componentText(message.components));
}
