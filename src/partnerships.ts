import {randomUUID} from 'node:crypto';
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelType,ContainerBuilder,MediaGalleryBuilder,MediaGalleryItemBuilder,MessageFlags,ModalBuilder,PermissionFlagsBits as P,TextInputBuilder,TextInputStyle,escapeMarkdown} from 'discord.js';
import type {Client,Interaction,Message} from 'discord.js';
import {authorizePanelPublication,ownerFor} from './owners.ts';
import {RuleError} from './economy.ts';
import {removeInvocation} from './command-cleanup.ts';
import {panelText,panelSeparator} from './panel-style.ts';

const prefix='nyvox:partnership:',ttl=15*60*1000;
const noMentions={parse:[] as []};
type Draft={id:string;owner:string;guild:string;channel:string;expires:number;busy:boolean};
type Details={name:string;body:string;invite:string;banner:string};
export function partnershipCommandName(content:string){return /^\.\s*parceria(?:\s|$)/i.test(content);}
export function partnershipInvite(raw:string){
 let url:URL;try{url=new URL(raw.trim());}catch{throw new RuleError('Informe um convite HTTPS oficial do Discord.');}
 const short=url.hostname==='discord.gg',long=url.hostname==='discord.com'||url.hostname==='www.discord.com';
 const code=short?/^\/([A-Za-z0-9_-]{2,100})\/?$/.exec(url.pathname):long?/^\/invite\/([A-Za-z0-9_-]{2,100})\/?$/.exec(url.pathname):null;
 if(url.protocol!=='https:'||url.username||url.password||url.port||!code)throw new RuleError('Informe um convite oficial discord.gg ou discord.com/invite.');
 return 'https://discord.gg/'+code[1];
}
export function partnershipBanner(raw:string){
 const input=raw.trim();if(!input)return '';
 let url:URL;try{url=new URL(input);}catch{throw new RuleError('Use um link HTTPS direto de imagem.');}
 // The bot does not download remote URLs; Discord renders the image as a media component.
 const hosts=new Set(['cdn.discordapp.com','media.discordapp.net','i.imgur.com','images.unsplash.com']);
 if(url.protocol!=='https:'||url.username||url.password||url.port||!hosts.has(url.hostname)||input.length>1000||!/\.(?:png|jpe?g|webp|gif)$/i.test(url.pathname)&&url.hostname!=='images.unsplash.com')throw new RuleError('Use um link direto PNG, JPG, WEBP ou GIF do Discord/Imgur, ou uma imagem do Unsplash.');
 return url.href;
}
export function partnershipDetails(name:string,body:string,invite:string,banner:string):Details{
 const title=name.trim(),description=body.trim();
 if(!title||title.length>100||/[\r\n]/.test(title)||!description||description.length>3500)throw new RuleError('Preencha o nome (até 100 caracteres) e o anúncio (até 3500).');
 return {name:title,body:description,invite:partnershipInvite(invite),banner:partnershipBanner(banner)};
}
export function partnershipPayload(d:Details){
 const c=new ContainerBuilder();
 if(d.banner)c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(d.banner).setDescription('Banner da parceria')));
 c.addTextDisplayComponents(panelText('## '+escapeMarkdown(d.name))).addTextDisplayComponents(panelText(d.body)).addSeparatorComponents(panelSeparator()).addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Entrar no servidor').setURL(d.invite)));
 return {components:[c],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
function field(id:string,label:string,max:number,required=true,style=TextInputStyle.Short){
 return new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setMaxLength(max).setRequired(required).setStyle(style));
}
export function partnershipModal(id:string){
 return new ModalBuilder().setCustomId(prefix+'submit:'+id).setTitle('Anúncio de parceria').addComponents(field('name','Nome do servidor',100),field('body','Texto do anúncio',3500,true,TextInputStyle.Paragraph),field('invite','Convite oficial do Discord',250),field('banner','Link direto do banner (opcional)',1000,false));
}
export class Partnerships{
 private drafts=new Map<string,Draft>();
 private blocked:(g:string,c:string)=>boolean;
 private audit:(id:string,g:string,u:string,action:string)=>void;
 constructor(blocked:(g:string,c:string)=>boolean,audit:(id:string,g:string,u:string,action:string)=>void){this.blocked=blocked;this.audit=audit;}
 private async destination(client:Client,d:Draft){
 const g=client.guilds.cache.get(d.guild);if(!g)throw new RuleError('Servidor indisponível.');
 const member=await g.members.fetch(d.owner).catch(()=>null);
 authorizePanelPublication(d.owner,member?.permissions.has(P.ManageGuild)??false);
 const c=await g.channels.fetch(d.channel).catch(()=>null),me=g.members.me;
 if(c?.type!==ChannelType.GuildText||this.blocked(g.id,c.id)||!me||!c.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory])||!member||!c.permissionsFor(member)?.has(P.ViewChannel))throw new RuleError('Canal de publicação indisponível ou sem permissões.');
 return c;
 }
 async command(m:Message<true>){
 if(!partnershipCommandName(m.content))return false;
 const notify=(content:string)=>m.author.send({content,allowedMentions:noMentions}).catch(()=>{});
 try{
 authorizePanelPublication(m.author.id,m.member?.permissions.has(P.ManageGuild)??false);
 if(!/^\.\s*parceria\s*$/i.test(m.content))throw new RuleError('Use .parceria sem argumentos.');
 if(!m.deletable)throw new RuleError('Conceda Gerenciar mensagens ao Nyvox neste canal.');
 const d:Draft={id:randomUUID(),owner:m.author.id,guild:m.guildId,channel:m.channelId,expires:Date.now()+ttl,busy:false};
 await this.destination(m.client,d);
 for(const [id,old] of this.drafts)if(!old.busy&&(old.expires<=Date.now()||old.owner===d.owner&&old.guild===d.guild))this.drafts.delete(id);
 this.drafts.set(d.id,d);
 try{await m.author.send({content:'Configure seu anúncio de parceria para **'+escapeMarkdown(m.guild.name)+'** — #'+escapeMarkdown(m.channel.type===ChannelType.GuildText?m.channel.name:'canal')+'. O formulário expira em 15 minutos.',components:[new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(prefix+'open:'+d.id).setLabel('Configurar anúncio').setStyle(ButtonStyle.Secondary))],allowedMentions:noMentions});}
 catch{this.drafts.delete(d.id);if(m.channel.isSendable())await m.channel.send({content:'Ative suas mensagens privadas para configurar a parceria.',allowedMentions:noMentions}).catch(()=>{});return true;}
 if(!await removeInvocation(m))await notify('Não consegui apagar seu comando.');
 }catch(e){await notify(e instanceof RuleError?e.message:'Não foi possível abrir a configuração.');}
 return true;
 }
 async interaction(i:Interaction){
 if(!(i.isButton()||i.isModalSubmit())||!i.customId.startsWith(prefix))return false;
 const reply=async(content:string)=>{if(i.deferred||i.replied)await i.editReply({content,allowedMentions:noMentions});else await i.reply({content,allowedMentions:noMentions,...(i.inGuild()?{flags:MessageFlags.Ephemeral as const}:{})});};
 try{
 const [action,id]=i.customId.slice(prefix.length).split(':');
 const d=this.drafts.get(id);
 if(i.inGuild()||!d||d.owner!==i.user.id||!ownerFor(i.user.id)||d.expires<=Date.now())throw new RuleError('Configuração expirada ou inválida. Use .parceria novamente.');
 if(d.busy)throw new RuleError('Publicação em andamento.');
 if(action==='open'&&i.isButton()){await i.showModal(partnershipModal(id));return true;}
 if(action==='submit'&&i.isModalSubmit()){
 const details=partnershipDetails(i.fields.getTextInputValue('name'),i.fields.getTextInputValue('body'),i.fields.getTextInputValue('invite'),i.fields.getTextInputValue('banner'));
 d.busy=true;
 try{
 await i.deferReply();
 const c=await this.destination(i.client,d);
 const posted=await c.send({...partnershipPayload(details),nonce:d.id.slice(0,25),enforceNonce:true});
 this.drafts.delete(id);
 this.audit(i.id,d.guild,d.owner,'Anúncio de parceria publicado');
 await reply('Anúncio publicado: https://discord.com/channels/'+d.guild+'/'+d.channel+'/'+posted.id);
 }finally{d.busy=false;}
 return true;
 }
 throw new RuleError('Ação inválida.');
 }catch(e){await reply(e instanceof RuleError?e.message:'Não foi possível publicar a parceria.').catch(()=>{});}
 return true;
 }
}
