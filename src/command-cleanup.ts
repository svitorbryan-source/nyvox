import type {Message,MessageCreateOptions} from 'discord.js';
import {ownerFor} from './owners.ts';
import {parsePrefix} from './prefix.ts';

// The founder's command messages are cleaned up; other members' normal messages are untouched.
export function silentCommandOwner(userId:string){return ownerFor(userId)?.name==='Hz';}
export function isKnownPrefixCommand(content:string){
 if(!content.startsWith('.'))return false;
 if(/^\.\s*missoes(?:\s|$)/i.test(content.normalize('NFD').replace(/[\u0300-\u036f]/g,'')))return true;
 if(/^\.\s*(?:informa(?:ç|c)(?:õ|o)es|parceria|afk|rep|rankrep|rankchat|invites|aniversario|stats|feedback|staffon|lembrete|say|changeatualizar|microbit|criarservidor|automation|cloud|rich|appbuilder|studio|showcase|sugestoes|eventos|rank\s+staff|rankvoice|tempvoice|painel\s+(?:rankvoice|tempvoice|staff|ferramentas)|boas[- ]?vindas|regra\s+staff|regras|painel\s+vagas|vagas|abrir\s+vagas|fechar\s+vagas|punicaorapida|modstatus|up|ban|unban|kick|warn|warns|warnings|fakeban|mute|unmute|timeout|untimeout|clear|slowmode|lock|unlock|hide|unhide|nick|removercargo|avatar|userinfo|renamecanal|topic|announce|logs?)(?:\s|$)/i.test(content)||/^\.(?:parceriabiox|projetos|sites|pdtools|son|antiscam|guard|status)(?:\s|$)/i.test(content))return true;
 try{return parsePrefix(content)!==null;}catch{return true;} // recognized command with invalid arguments
}
const deleted=new WeakSet<Message>();
export async function removeInvocation(message:Message){
 if(deleted.has(message))return true;
 if(!message.deletable)return false;
 try{await message.delete();deleted.add(message);return true;}
 catch(e){if(e&&typeof e==='object'&&'code' in e&&e.code===10008){deleted.add(message);return true;}return false;}
}
export async function cleanupInvocation(message:Message){
 if(!message.inGuild()||message.author.bot||message.webhookId||message.system||!silentCommandOwner(message.author.id)||!isKnownPrefixCommand(message.content))return false;
 return removeInvocation(message);
}
export function commandReply(message:Message,options:MessageCreateOptions){
 if(silentCommandOwner(message.author.id)&&message.channel.isSendable())return message.channel.send({...options,allowedMentions:{...options.allowedMentions,repliedUser:false}});
 return message.reply(options);
}
