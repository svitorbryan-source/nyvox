import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ContainerBuilder,MediaGalleryBuilder,MediaGalleryItemBuilder,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import type {Message} from 'discord.js';
import {ownerFor} from './owners.ts';
import {RuleError} from './economy.ts';
import {removeInvocation} from './command-cleanup.ts';
import {BIOX_URL} from './biox.ts';
import {panelText,panelSeparator} from './panel-style.ts';
import {readFileSync} from 'node:fs';
const MAX_BYTES=8*1024*1024;
export function safeBannerURL(value:string){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['cdn.discordapp.com','media.discordapp.net'].includes(u.hostname)&&/^\/attachments\/\d{17,20}\/\d{17,20}\/[^/]+$/.test(u.pathname)?u.href:null;}catch{return null;}
}
type BannerSource={attachments:readonly string[];images:readonly string[];components:readonly unknown[]};
export function bannerURL(source:BannerSource){
 const gallery:string[]=[];
 function visit(x:unknown){
  if(!x||typeof x!=='object')return;
  const o=x as {type?:number;items?:unknown[];components?:unknown[];media?:{url?:string}};
  if(o.type===12&&Array.isArray(o.items))for(const item of o.items){const url=(item as {media?:{url?:string}})?.media?.url;if(typeof url==='string')gallery.push(url);}
  if(Array.isArray(o.components))o.components.forEach(visit);
 }
 source.components.forEach(visit);
 const urls=[...new Set((gallery.length?gallery:source.images.length?source.images:source.attachments).map(safeBannerURL).filter((x):x is string=>Boolean(x)))];
 if(urls.length!==1)throw new RuleError('Responda à divulgação original com um único banner ou anexe a imagem original ao comando.');
 return urls[0];
}
export function imageExt(b:Buffer){
 if(b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'png';
 if(b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255)return 'jpg';
 if(b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'webp';
 if(b.length>=6&&['GIF87a','GIF89a'].includes(b.toString('ascii',0,6)))return 'gif';
 throw new RuleError('O banner precisa ser PNG, JPG, WEBP ou GIF.');
}
async function originalBanner(url:string){
 if(!safeBannerURL(url))throw new RuleError('Use uma imagem anexada ao Discord.');
 const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok||!response.body||Number(response.headers.get('content-length')||0)>MAX_BYTES)throw new RuleError('Não consegui obter o banner original. Anexe a imagem ao comando (até 8 MB).');
 const chunks:Buffer[]=[];let size=0;const reader=response.body.getReader();
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_BYTES){await reader.cancel();throw new RuleError('Banner acima de 8 MB.');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 const attachment=Buffer.concat(chunks);return {attachment,name:'biox-banner.'+imageExt(attachment)};
}
export function bioxUpdateText(content:string){
 const match=/^\.(?:biox|parceriabiox)(?:\s+([\s\S]*))?$/i.exec(content.trim());
 const body=match?.[1]?.trim()??'';
 if(!body||body.length>1800)throw new RuleError('Use .biox seguido do texto da atualização (1 a 1800 caracteres).');
 return body;
}
export function bioxPromoPayload(file:{attachment:Buffer;name:string},body:string){
 if(!body.trim()||body.length>1800)throw new RuleError('Informe o texto da atualização (1 a 1800 caracteres).');
 const container=new ContainerBuilder()
 .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://'+file.name).setDescription('BioX')))
 .addTextDisplayComponents(panelText(body))
 .addSeparatorComponents(panelSeparator())
 .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setLabel('Acessar BioX').setStyle(ButtonStyle.Link).setURL(BIOX_URL)));
 return {components:[container],files:[file],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:{parse:[] as []}};
}
export function isBioxChannel(channel:string){return channel.normalize('NFD').replace(/[^\p{L}\p{N}]/gu,'').toLowerCase()==='biox';}
export function bioxPromoCommand(content:string,channel:string,owner:boolean){
 const value=content.trim();
 if(/^\.parceriabiox(?:\s|$)/i.test(value))return true;
 if(/^\.biox\s+<@!?\d{17,20}>$/i.test(value))return false;
 if(/^\.biox\s+\S/i.test(value))return true;
 return owner&&isBioxChannel(channel)&&/^\.biox$/i.test(value);
}
export function bundledBioxBanner(){const attachment=readFileSync(new URL('../assets/biox-banner.webp',import.meta.url));if(imageExt(attachment)!=='webp'||attachment.length>MAX_BYTES)throw new RuleError('Banner BioX inválido.');return {attachment,name:'biox-banner.webp'};}
export function promoAuthorized(user:string,manageGuild:boolean,_channel:string,guildId:string){
 if(!ownerFor(user)||!manageGuild)throw new RuleError('Somente donos do Nyvox com Gerenciar servidor podem publicar atualizações da BioX.');
 const fixed=process.env.VEXORA_GUILD_ID?.trim();if(fixed&&fixed!==guildId)throw new RuleError('Publique apenas no servidor configurado.');
}
const busy=new Set<string>();
export async function publishBioxPromo(m:Message){
 if(!bioxPromoCommand(m.content,'name' in m.channel?m.channel.name??'':'',Boolean(ownerFor(m.author.id))))return false;
 if(!m.inGuild()||!m.channel.isSendable()||!('name' in m.channel))throw new RuleError('Use em um canal de texto do servidor.');
 const body=bioxUpdateText(m.content);
 promoAuthorized(m.author.id,m.member?.permissions.has(P.ManageGuild)??false,m.channel.name,m.guildId);
 const me=m.guild.members.me??await m.guild.members.fetchMe();
 if(!m.channel.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory,P.AttachFiles]))throw new RuleError('Conceda ao Nyvox acesso, envio, leitura do histórico e anexar arquivos.');
 if(!m.channel.permissionsFor(me)?.has(P.ManageMessages)||!m.deletable)throw new RuleError('Conceda ao Nyvox Gerenciar mensagens neste canal para publicar sem mostrar o comando.');
 if(busy.has(m.channelId))throw new RuleError('Já existe uma publicação em andamento.');
 busy.add(m.channelId);
 try{
  let file=bundledBioxBanner();
  if(/^\.parceriabiox(?:\s|$)/i.test(m.content)&&(m.reference||m.attachments.size)){
  let source=m;
  if(m.reference){
   if(m.reference.channelId!==m.channelId||m.reference.guildId&&m.reference.guildId!==m.guildId)throw new RuleError('Responda à mensagem original neste mesmo canal.');
   source=await m.fetchReference();
   if(source.channelId!==m.channelId||source.guildId!==m.guildId)throw new RuleError('Mensagem original inválida.');
  }
  const url=bannerURL({attachments:source.attachments.filter(a=>a.contentType?.startsWith('image/')??/\.(png|jpe?g|webp|gif)$/i.test(a.name)).map(a=>a.url),images:source.embeds.flatMap(e=>e.image?.url?[e.image.url]:[]),components:source.components.map(c=>c.toJSON())});
  file=await originalBanner(url);
  }
  await m.channel.send({...bioxPromoPayload(file,body),nonce:m.id,enforceNonce:true});
  // Never edit or delete the original message, which may belong to another application.
  if(!await removeInvocation(m)){console.error('Não foi possível apagar o comando BioX.');
   await m.author.send({content:'A atualização foi publicada, mas não consegui apagar seu comando. Apague apenas a mensagem do comando manualmente.',allowedMentions:{parse:[]}}).catch(()=>{});
  }
  return true;
 }finally{busy.delete(m.channelId);}
}
