import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelType,ContainerBuilder,MediaGalleryBuilder,MediaGalleryItemBuilder,MessageFlags,ModalBuilder,TextInputBuilder,TextInputStyle,PermissionFlagsBits as P,escapeMarkdown} from 'discord.js';
import type {Message,ButtonInteraction,ModalSubmitInteraction,Guild,TextChannel} from 'discord.js';
import {readFileSync} from 'node:fs';
import {panelText,panelSeparator} from './panel-style.ts';
import {authorizePanelPublication} from './owners.ts';
import {removeInvocation} from './command-cleanup.ts';
import {privateDestination} from './staff-logs.ts';
import {RuleError} from './economy.ts';
import {embed} from './views.ts';
const noMentions={parse:[] as []};
const color=0x8b5cf6;
const prefix='nyvox:recruit:';
const snow=/^\d{17,20}$/;
const maxGif=4*1024*1024;
export const RULES=[
 ['Spam e flood','Evite mensagens repetitivas, GIFs maliciosos, marcações excessivas e tentativas de mencionar everyone ou here.'],
 ['Divulgação e comércio','Não divulgue outros servidores nem realize vendas, trocas ou negociações, inclusive no privado.'],
 ['Privacidade','Não compartilhe ou solicite dados pessoais, fotos, senhas, documentos ou informações sensíveis.'],
 ['Evasão de punição','Contas alternativas usadas para burlar punições resultarão em banimento permanente de ambas as contas, sem apelação.'],
 ['Conteúdo inadequado','Não envie conteúdo sexual, sensível, malicioso ou impróprio, mesmo em tom de brincadeira.'],
 ['Violência','É proibido incentivar ou fazer apologia à violência, crimes, automutilação ou suicídio.'],
 ['Respeito','Não pratique ofensas, discriminação, ameaças ou provocações. Mantenha também seu perfil adequado às regras.'],
 ['Drogas ilícitas','É proibido incentivar o consumo, a venda ou a divulgação de drogas ilegais.'],
 ['Off-topic','Utilize cada canal para sua finalidade.']
] as const;
export function isRulesGif(data:Buffer){return data.length>=13&&data.length<=maxGif&&['GIF87a','GIF89a'].includes(data.subarray(0,6).toString('ascii'));}
export function rulesPanel(gif?:Buffer){
 const container=new ContainerBuilder().setAccentColor(color);
 const files=gif&&isRulesGif(gif)?[{name:'regras-veroxa.gif',attachment:gif}]:[];
 if(files.length)container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://regras-veroxa.gif').setDescription('Árvore em preto e branco, GIF animado')));
 container.addTextDisplayComponents(panelText('## 📋 Bem-vindo à Veroxa!\nConfira as regras para manter nossa comunidade organizada, segura e acolhedora.')).addSeparatorComponents(panelSeparator());
 container.addTextDisplayComponents(panelText(RULES.map(([title,body],i)=>'**'+(i+1)+' ┃ '+title+'**\n'+body).join('\n\n')));
 container.addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('## 🚨 Observações\n• A moderação poderá agir em situações não previstas nas regras, com imparcialidade.\n• As regras poderão ser atualizadas mediante aviso.\n• Utilize o bom senso nos chats e calls.\n• Questione decisões da equipe de forma respeitosa.\n\n-# O desconhecimento das regras não isenta ninguém de punições.'));
 return {components:[container],files,flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
async function attachedGif(m:Message<true>){
 const attachments=[...m.attachments.values()];
 if(!attachments.length){try{const data=readFileSync(new URL('../assets/regras.gif',import.meta.url));if(isRulesGif(data))return data;}catch{}return undefined;}
 if(attachments.length!==1)throw new RuleError('Anexe somente um GIF de até 4 MB.');
 const a=attachments[0],url=new URL(a.url);
 if(a.size>maxGif||!a.name.toLowerCase().endsWith('.gif')||url.protocol!=='https:'||!['cdn.discordapp.com','media.discordapp.net'].includes(url.hostname)||url.username||url.password||url.port)throw new RuleError('Anexe somente um GIF de até 4 MB pelo Discord.');
 const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok||!response.body)throw new RuleError('Não consegui baixar o GIF. Envie novamente.');
 const reader=response.body.getReader(),parts:Buffer[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxGif){await reader.cancel();throw new RuleError('O GIF excede 4 MB.');}parts.push(Buffer.from(value));}}finally{reader.releaseLock();}
 const gif=Buffer.concat(parts);if(!isRulesGif(gif))throw new RuleError('O arquivo não é um GIF válido.');return gif;
}
export function recruitmentPanel(destination:string){
 const c=new ContainerBuilder().setAccentColor(color);
 c.addTextDisplayComponents(panelText('## 💜 Faça parte da nossa equipe\nAs vagas da Veroxa estão abertas! Se você gosta de ajudar, tem responsabilidade e quer contribuir com a comunidade, envie sua candidatura.')).addSeparatorComponents(panelSeparator())
 .addTextDisplayComponents(panelText('**O que buscamos**\n• Respeito e maturidade.\n• Disponibilidade e compromisso.\n• Boa comunicação e vontade de aprender.\n\n**Como participar**\nPreencha o formulário com sinceridade. A equipe analisará sua candidatura; o envio não garante aprovação.\n-# Não envie idade, telefone, documentos, senhas ou outros dados pessoais.'))
 .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(prefix+'open:'+destination).setLabel('Quero me candidatar').setEmoji('📋').setStyle(ButtonStyle.Primary)));
 return {components:[c],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
export function recruitmentModal(destination:string,panel:string){
 const field=(id:string,label:string,max:number,style=TextInputStyle.Paragraph)=>new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(true).setMinLength(2).setMaxLength(max));
 return new ModalBuilder().setCustomId(prefix+'submit:'+destination+':'+panel).setTitle('Candidatura • Veroxa').addComponents(field('area','Qual área deseja integrar?',80,TextInputStyle.Short),field('motivo','Por que deseja entrar na equipe?',500),field('experiencia','Possui experiência? Conte um pouco.',400),field('disponibilidade','Qual sua disponibilidade?',180));
}
async function destinationFor(g:Guild,id:string,blocked:(g:string,c:string)=>boolean){
 const c=await g.channels.fetch(id,{force:true}).catch(()=>null);
 if(c?.type!==ChannelType.GuildText||c.guildId!==g.id||blocked(g.id,c.id)||!privateDestination(c))throw new RuleError('O canal de candidaturas precisa ser privado e acessível ao Nyvox.');
 return c;
}
export async function serverPanelCommand(m:Message<true>,blocked:(g:string,c:string)=>boolean){
 const match=/^\.\s*(regras|vagas)(?:\s+([\s\S]*))?$/i.exec(m.content.trim());if(!match)return false;
 try{
  authorizePanelPublication(m.author.id,m.member?.permissions.has(P.ManageGuild)??false);
  const c=m.channel;if(c.type!==ChannelType.GuildText||blocked(m.guildId,c.id))throw new RuleError('Use um canal de texto comum.');
  const me=await m.guild.members.fetchMe();
  if(!c.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ManageMessages])||!m.deletable)throw new RuleError('Conceda ao Nyvox Ver canal, Enviar mensagens e Gerenciar mensagens.');
  const args=(match[2]??'').trim();
  if(match[1].toLowerCase()==='regras'){
   if(args)throw new RuleError('Use .regras com o GIF anexado à mesma mensagem.');
   const gif=await attachedGif(m);
   if(gif&&!c.permissionsFor(me)?.has(P.AttachFiles))throw new RuleError('Conceda ao Nyvox Anexar arquivos.');
   await c.send({...rulesPanel(gif),nonce:m.id,enforceNonce:true});
  }else{
   const id=/^<#(\d{17,20})>$/.exec(args)?.[1]??(snow.test(args)?args:undefined);
   if(!id)throw new RuleError('Use .vagas #canal-privado para receber as candidaturas.');
   const dest=await destinationFor(m.guild,id,blocked);
   if(dest.id===c.id)throw new RuleError('O canal de candidaturas deve ser diferente do canal do painel.');
   await c.send({...recruitmentPanel(dest.id),nonce:m.id,enforceNonce:true});
  }
  await removeInvocation(m);
 }catch(e){if(m.channel.isSendable())await m.channel.send({content:e instanceof RuleError?e.message:'Não foi possível publicar o painel.',allowedMentions:noMentions}).catch(()=>{});}
 return true;
}
const active=new Set<string>(),recent=new Map<string,number>();
function clean(v:string,max:number){v=v.trim();if(v.length<2||v.length>max)throw new RuleError('Preencha todos os campos corretamente.');if(/\b(?:mfa\.[\w-]{20,}|sk-[\w-]{20,}|gsk_[\w-]{20,}|[\w-]{24,}\.[\w-]{6,}\.[\w-]{20,})\b/i.test(v))throw new RuleError('Não inclua credenciais.');return escapeMarkdown(v).replace(/@/g,'@\u200b');}
export async function recruitmentInteraction(i:ButtonInteraction|ModalSubmitInteraction,blocked:(g:string,c:string)=>boolean){
 if(!i.customId.startsWith(prefix))return false;
 try{
  if(!i.guild||i.user.bot)throw new RuleError('Use o painel de vagas no servidor.');
  const [action,dest,panel,...rest]=i.customId.slice(prefix.length).split(':');
  if(!snow.test(dest)||rest.length)throw new RuleError('Painel inválido.');
  if(i.isButton()&&action==='open'&&!panel&&i.message.author.id===i.client.user.id){await i.showModal(recruitmentModal(dest,i.message.id));return true;}
  if(!i.isModalSubmit()||action!=='submit'||!snow.test(panel)||!i.isFromMessage()||i.message.id!==panel||i.message.author.id!==i.client.user.id||!JSON.stringify(i.message.components.map(c=>c.toJSON())).includes(prefix+'open:'+dest))throw new RuleError('Formulário inválido ou desatualizado.');
  const key=i.guild.id+':'+i.user.id,now=Date.now();
  for(const [k,until] of recent)if(until<=now)recent.delete(k);
  if(active.has(key)||(recent.get(key)??0)>now)throw new RuleError('Aguarde antes de enviar outra candidatura.');
  if(active.size>=100||recent.size>=5000)throw new RuleError('Central ocupada. Tente novamente mais tarde.');
  active.add(key);
  try{
   await i.deferReply({flags:MessageFlags.Ephemeral});
   const d=await destinationFor(i.guild,dest,blocked);
   const fields=[{name:'Candidato',value:'<@'+i.user.id+'>'},{name:'Área',value:clean(i.fields.getTextInputValue('area'),80)},{name:'Motivação',value:clean(i.fields.getTextInputValue('motivo'),500)},{name:'Experiência',value:clean(i.fields.getTextInputValue('experiencia'),400)},{name:'Disponibilidade',value:clean(i.fields.getTextInputValue('disponibilidade'),180)}];
   await d.send({embeds:[embed('📋 Nova candidatura','Recebida pelo painel de vagas.').setColor(color).addFields(fields).setTimestamp()],allowedMentions:noMentions,nonce:i.id,enforceNonce:true});
   recent.set(key,now+3600000);
   await i.editReply({content:'💜 Candidatura enviada! Aguarde a análise da equipe.',allowedMentions:noMentions});
  }finally{active.delete(key);}
 }catch(e){const content=e instanceof RuleError?e.message:'Não foi possível enviar a candidatura. Tente novamente.';if(i.deferred||i.replied)await i.editReply({content,allowedMentions:noMentions}).catch(()=>{});else await i.reply({content,flags:MessageFlags.Ephemeral,allowedMentions:noMentions}).catch(()=>{});}
 return true;
}
