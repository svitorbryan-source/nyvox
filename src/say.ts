import {MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import type {Message} from 'discord.js';
import {authorizeSay} from './owners.ts';
import {RuleError} from './economy.ts';
import {removeInvocation} from './command-cleanup.ts';

const pattern=/^\.\s*say(?:\s|$)/i;
export async function publishSay(m:Message,record:(id:string,guild:string,user:string)=>void){
 if(!pattern.test(m.content))return false;
 if(!m.inGuild()||m.author.bot||m.webhookId||m.system)return true;
 const notify=async(content:string)=>{await m.author.send({content,allowedMentions:{parse:[]}}).catch(()=>{});};
 let body:string;
 try{
  body=authorizeSay(m.author.id,m.content.replace(pattern,''));
  const ch=m.channel;
  if(!ch.isSendable())throw new RuleError('Não é possível publicar neste canal.');
  const permissions=ch.permissionsFor(m.client.user.id);
  if(!permissions?.has([P.ViewChannel,ch.isThread()?P.SendMessagesInThreads:P.SendMessages]))throw new RuleError('Conceda ao Nyvox permissão para enviar mensagens neste canal.');
  if(!m.deletable)throw new RuleError('Conceda ao Nyvox Gerenciar mensagens neste canal ou use /say.');
  // Delete first: never publish a second visible copy while the invocation remains.
  if(!await removeInvocation(m))throw new RuleError('Não consegui apagar seu comando. A mensagem não foi publicada.');
  try{
   await ch.send({content:body,allowedMentions:{parse:[]},flags:MessageFlags.SuppressEmbeds,nonce:m.id,enforceNonce:true});
  }catch{
   await notify('Não consegui confirmar a publicação após apagar o comando. Confira o canal antes de tentar novamente. Seu texto:\n\n'+body);
   return true;
  }
  try{record(m.id,m.guildId,m.author.id);}catch{console.error('Falha ao registrar ação .say.');}
 }catch(e){
  await notify(e instanceof RuleError?e.message:'Não foi possível concluir .say.');
 }
 return true;
}
