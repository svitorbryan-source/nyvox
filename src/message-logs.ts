import {ChannelType,EmbedBuilder,PermissionFlagsBits as P} from 'discord.js';
import type {Message,PartialMessage} from 'discord.js';
import {isKnownPrefixCommand} from './command-cleanup.ts';
import {renderMessageCard,type MessageCardData} from './message-card.ts';
type Msg=Message|PartialMessage;
export function canLogMessage(m:Msg){
 if(!m.guild||m.author?.bot||m.webhookId||m.system)return false;
 if(typeof m.content==='string'&&isKnownPrefixCommand(m.content))return false;
 const c=m.guild.channels.cache.get(m.channelId);
 if(!c||!c.isTextBased())return false;
 // Threads inherit visibility from their parent. This also covers forum/media
 // posts and text chat attached to voice/stage channels where Discord supports it.
 const permissionChannel=c.isThread()?c.parent:c;
 return Boolean(permissionChannel?.permissionsFor(m.guild.roles.everyone)?.has(P.ViewChannel));
}
export function messageChanged(a:Msg,b:Msg){
 return typeof a.content==='string'&&typeof b.content==='string'&&(a.content!==b.content||a.attachments.size!==b.attachments.size||[...a.attachments.keys()].some(id=>!b.attachments.has(id)));
}
// Redact common secrets and personal contact/ID formats; never reproduce files or attachment URLs.
export function safeMessageText(text:string){
 const clean=text.replace(/\b(?:mfa\.[\w-]{20,}|[\w-]{24,}\.[\w-]{6,}\.[\w-]{20,}|(?:sk-|gsk_|ghp_|github_pat_)[\w-]{16,})\b/gi,'[credencial ocultada]')
 .replace(/\b(?:senha|password|token|api[_ -]?key|secret|segredo)\s*[:=]\s*\S+/gi,'[credencial ocultada]')
 .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,'[e-mail ocultado]')
 .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g,'[número ocultado]')
 .replace(/(?:https?:\/\/|www\.)[^\s<>]+/gi,'[link ocultado]')
 .replace(/[\x00-\x08\x0b-\x1f\x7f]/g,'')
 .replace(/@/g,'@\u200b').replace(/\x60/g,'ˋ');
 return clean.length>960?clean.slice(0,960)+'… (resumida)':clean;
}
function content(m:Msg){
 const text=safeMessageText(m.content??'');
 const attachments=m.attachments.size;
 return '\x60\x60\x60\n'+(text.trim()?text:'Sem conteúdo de texto')+'\n\x60\x60\x60'+(attachments?'\n📎 '+attachments+' anexo(s) — arquivos não reproduzidos.':'');
}
export function messageLogView(kind:'editados'|'deletados',before:Msg,after?:Msg,now=Date.now()){
 const edited=kind==='editados',u=before.author;
 const e=new EmbedBuilder().setColor(edited?0xfee75c:0xed4245).setTitle(edited?'✏️ Mensagem editada':'🗑️ Mensagem apagada')
 .setDescription((u?'<@'+u.id+'>':'Autor indisponível')+(edited?' editou uma mensagem.':' • Autor da mensagem.'))
 .addFields({name:'Canal de texto',value:'<#'+before.channelId+'>'},{name:edited?'Antes da edição':'Mensagem original',value:content(before)});
 if(edited&&after)e.addFields({name:'Depois da edição',value:content(after)},{name:'Mensagem',value:'[Abrir no Discord]('+after.url+')'});
 e.addFields({name:'Enviada em',value:'<t:'+Math.floor(before.createdTimestamp/1000)+':f>',inline:true},{name:'ID da mensagem',value:'\x60'+before.id+'\x60',inline:true});
 if(u)e.setAuthor({name:u.username,iconURL:u.displayAvatarURL({size:128})}).setThumbnail(u.displayAvatarURL({size:128}));
 return e.setTimestamp(now).setFooter({text:'Nyvox • '+(edited?'Edições':'Exclusões')+(u?' • ID: '+u.id:'')});
}

export function messageCardData(kind:'editados'|'deletados',before:Msg,after?:Msg,now=Date.now()):MessageCardData{
 const safe=(m:Msg)=>({text:safeMessageText(m.content??'').trim()||'Sem conteúdo de texto',attachments:m.attachments.size});
 const c=before.guild?.channels.cache.get(before.channelId),u=before.author;
 return {kind,guild:safeMessageText(before.guild?.name??'Servidor').slice(0,80),channel:safeMessageText(c&&'name' in c?c.name:'canal').slice(0,80),name:safeMessageText(u?.username??'Autor indisponível').slice(0,80),userId:u?.id??'Não disponível',messageId:before.id,channelId:before.channelId,created:before.createdTimestamp,eventTime:now,before:safe(before),...(kind==='editados'&&after?{after:safe(after)}:{})};
}
export function messageLogImage(kind:'editados'|'deletados',before:Msg,after?:Msg,now=Date.now()){
 return renderMessageCard(messageCardData(kind,before,after,now),before.author?.displayAvatarURL({extension:'png',size:64,forceStatic:true}));
}
