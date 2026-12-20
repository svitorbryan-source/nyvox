import {DatabaseSync} from 'node:sqlite';
import {AttachmentBuilder,ChannelType,ContainerBuilder,MediaGalleryBuilder,MediaGalleryItemBuilder,MessageFlags,PermissionFlagsBits as P,SeparatorBuilder,SeparatorSpacingSize,TextDisplayBuilder,escapeMarkdown} from 'discord.js';
import type {Message,GuildMember} from 'discord.js';
import {RuleError} from './economy.ts';
import {ownerFor,requireNyvoxOwner} from './owners.ts';
import {commandReply} from './command-cleanup.ts';

const snowflake=/^\d{17,20}$/;
const noMentions={parse:[] as [],repliedUser:false};
const LEGACY_WARNING='**Canal anti-scam — não envie mensagens.**\nQualquer mensagem de um membro comum neste canal resulta em expulsão automática do servidor (kick). Este canal não é destinado a conversas ou denúncias.';
export const ANTI_SCAM_WARNING='# 🛡️ SISTEMA ANTI-SCAM\n**⚠️ ATENÇÃO — NÃO ENVIE MENSAGENS NESTE CANAL.**\n\nEste canal é reservado ao sistema de proteção da comunidade contra mensagens automatizadas e tentativas de golpe.\n\n## Como funciona?\n• Qualquer mensagem, link, imagem ou arquivo enviado por um membro comum resulta em **expulsão automática (kick)**.\n• A regra vale mesmo para mensagens de teste ou enviadas por engano.\n• Bots, donos e moderadores autorizados são isentos.\n\n## Precisa de ajuda?\nUse os canais apropriados de suporte ou entre em contato com a equipe. Não utilize este canal para denúncias ou conversas.\n\n-# Nyvox • Proteção automática do servidor';
async function antiScamPanel(m:Message<true>){
 const attachment=m.attachments.first();
 const files:AttachmentBuilder[]=[];
 let imageName:string|undefined;
 if(attachment){
  if(m.attachments.size!==1||attachment.size>25*1024*1024||!/\.(png|jpe?g|gif|webp)$/i.test(attachment.name??''))throw new RuleError('Anexe somente uma imagem PNG, JPG, GIF ou WEBP de até 25 MB.');
  const url=new URL(attachment.url);
  if(url.protocol!=='https:'||!['cdn.discordapp.com','media.discordapp.net'].includes(url.hostname))throw new RuleError('A imagem precisa ser anexada diretamente ao Discord.');
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new RuleError('Não foi possível baixar a imagem anexada.');
  const data=Buffer.from(await response.arrayBuffer());
  if(!data.length||data.length>25*1024*1024)throw new RuleError('A imagem deve ter no máximo 25 MB.');
  imageName='anti-scam.'+(/\.(png|jpe?g|gif|webp)$/i.exec(attachment.name??'')?.[1].toLowerCase()??'png');
  files.push(new AttachmentBuilder(data,{name:imageName}));
 }
 const panel=new ContainerBuilder();
 if(imageName)panel.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://'+imageName).setDescription('Painel Anti Scam')));
 panel.addTextDisplayComponents(new TextDisplayBuilder().setContent(ANTI_SCAM_WARNING))
  .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
  .addTextDisplayComponents(new TextDisplayBuilder().setContent('-# Nyvox • Proteção automática do servidor'));
 return {components:[panel],files,flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
export function kickNotice(id:string,username:string){
 return '## 🛡️ Expulsão automática\n<@'+id+'> ('+escapeMarkdown(username).slice(0,100)+') foi expulso do servidor.\n**Motivo:** envio de mensagem no canal anti-scam.\n**Ação:** Kick realizado com sucesso.\n-# Nyvox • Sistema anti-scam';
}
export class AntiScamStore{
 private db:DatabaseSync;
 constructor(path:string){
  this.db=new DatabaseSync(path);
  this.db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS nyvox_anti_scam(guild TEXT PRIMARY KEY,channel TEXT NOT NULL);');
 }
 close(){this.db.close();}
 get(guild:string){return (this.db.prepare('SELECT channel FROM nyvox_anti_scam WHERE guild=?').get(guild) as {channel:string}|undefined)?.channel;}
 set(guild:string,channel:string){if(!snowflake.test(guild)||!snowflake.test(channel))throw new RuleError('Canal ou servidor inválido.');this.db.prepare('INSERT INTO nyvox_anti_scam(guild,channel) VALUES(?,?) ON CONFLICT(guild) DO UPDATE SET channel=excluded.channel').run(guild,channel);}
 disable(guild:string){return Boolean(this.db.prepare('DELETE FROM nyvox_anti_scam WHERE guild=?').run(guild).changes);}
}
export type AntiScamCommand={action:'status'|'disable'}|{action:'enable';channel:string};
export function parseAntiScam(content:string):AntiScamCommand|null{
 const match=/^\.antiscam(?:\s+([\s\S]*))?$/i.exec(content.trim());
 if(!match)return null;
 const arg=(match[1]??'').trim();
 if(!arg||/^status$/i.test(arg))return {action:'status'};
 if(/^desativar$/i.test(arg))return {action:'disable'};
 const channel=/^(?:ativar\s+)?<#(\d{17,20})>$/i.exec(arg);
 if(channel)return {action:'enable',channel:channel[1]};
 throw new RuleError('Use .antiscam ativar #canal, .antiscam status ou .antiscam desativar.');
}
export function protectedMember(member:GuildMember){
 return member.user.bot||member.id===member.guild.ownerId||Boolean(ownerFor(member.id))||member.permissions.any([P.Administrator,P.ManageGuild,P.KickMembers,P.BanMembers,P.ModerateMembers]);
}
const configuring=new Set<string>();
const pending=new Set<string>();
export async function antiScamCommand(m:Message<true>,store:AntiScamStore){
 if(!/^\.antiscam(?:\s|$)/i.test(m.content.trim()))return false;
 const guild=m.guild;
 try{
  requireNyvoxOwner(m.author.id);
  const command=parseAntiScam(m.content);if(!command)return false;
  if(command.action==='status'){const id=store.get(guild.id);await commandReply(m,{content:id?'Anti-scam ativo em <#'+id+'>. Mensagens de membros comuns causam kick.':'Anti-scam desativado.',allowedMentions:noMentions});return true;}
  if(configuring.has(guild.id))throw new RuleError('Outra configuração está em andamento.');
  configuring.add(guild.id);
  try{
   if(command.action==='disable'){
    const id=store.get(guild.id);store.disable(guild.id);
    if(id){const channel=await guild.channels.fetch(id).catch(()=>null);if(channel?.type===ChannelType.GuildText)await channel.send({content:'**Anti-scam desativado.** O envio de mensagens não causa mais expulsão automática.',allowedMentions:noMentions}).catch(()=>{});}
    await commandReply(m,{content:'Anti-scam desativado.',allowedMentions:noMentions});return true;
   }
   if(command.action!=='enable')return true;
   const channel=await guild.channels.fetch(command.channel);
   if(!channel||channel.type!==ChannelType.GuildText||channel.guildId!==guild.id)throw new RuleError('Escolha um canal de texto deste servidor.');
   const me=await guild.members.fetchMe();
   if(!me.permissions.has(P.KickMembers))throw new RuleError('Conceda ao Nyvox a permissão Expulsar membros.');
   if(!channel.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory])||(m.attachments.size>0&&!channel.permissionsFor(me)?.has(P.AttachFiles)))throw new RuleError('O Nyvox precisa ver o canal, ler histórico e enviar mensagens; para imagens, também precisa de Anexar arquivos.');
   const previous=store.get(guild.id);
   if(previous===channel.id){
    const recent=await channel.messages.fetch({limit:50}).catch(()=>null);
    const warning=recent?.find(msg=>msg.author.id===me.id&&(msg.content===LEGACY_WARNING||msg.content===ANTI_SCAM_WARNING));
    if(warning)await warning.edit({...await antiScamPanel(m),attachments:[]});
    else await channel.send(await antiScamPanel(m));
    await commandReply(m,{content:'Aviso anti-scam atualizado em <#'+channel.id+'>. A proteção continua ativa.',allowedMentions:noMentions});return true;
   }
   await channel.send(await antiScamPanel(m));
   store.set(guild.id,channel.id);
   if(previous){const old=await guild.channels.fetch(previous).catch(()=>null);if(old?.type===ChannelType.GuildText)await old.send({content:'**Anti-scam desativado neste canal.** A proteção foi movida.',allowedMentions:noMentions}).catch(()=>{});}
   await commandReply(m,{content:'Anti-scam ativado em <#'+channel.id+'>. Membros comuns que enviarem mensagens serão expulsos. Bots e equipe com permissões administrativas ficam isentos.',allowedMentions:noMentions});
  }finally{configuring.delete(guild.id);}
 }catch(e){await commandReply(m,{content:e instanceof RuleError?e.message:'Não foi possível configurar o anti-scam. Confira as permissões do Nyvox.',allowedMentions:noMentions}).catch(()=>{});}
 return true;
}
export async function antiScamMessage(m:Message<true>,store:AntiScamStore){
 if(m.author.bot||m.webhookId||m.system||store.get(m.guildId)!==m.channelId)return false;
 const key=m.guildId+':'+m.author.id;
 if(pending.has(key))return true;
 pending.add(key);
 try{
  const member=await m.guild.members.fetch({user:m.author.id,force:true}).catch(()=>null);
  if(!member||protectedMember(member))return false;
  if(store.get(m.guildId)!==m.channelId)return false;
  if(!member.kickable){console.warn('Nyvox anti-scam: membro não expulsável; confira a hierarquia de cargos.');return true;}
  await member.kick('Nyvox anti-scam: mensagem em canal de proteção com aviso de expulsão.');
  if(m.deletable)await m.delete().catch(()=>{});
  if(m.channel.isSendable())await m.channel.send({content:kickNotice(m.author.id,m.author.username),allowedMentions:noMentions}).catch(()=>{console.warn('Nyvox anti-scam: kick realizado, mas não foi possível publicar o registro.');});
 }catch{console.warn('Nyvox anti-scam: falha ao expulsar membro.');}
 finally{pending.delete(key);}
 return true;
}
