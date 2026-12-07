import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, escapeMarkdown } from 'discord.js';
import {panelArtwork} from './panel-style.ts';
import {containerPayload} from './container-view.ts';
import {MessageFlags} from 'discord.js';
import type {Message} from 'discord.js';
import type {MessageCreateOptions} from 'discord.js';
import type { Giveaway } from './giveaways.ts';
type Banner = 'geral'|'recado'|'sorteio';
const banners = new WeakMap<EmbedBuilder,Banner>();
export function embed(title:string,description:string,banner?:Banner){
  const e=new EmbedBuilder().setTitle(title).setDescription(description);
  if(banner)banners.set(e,banner);
  return e;
}
// Keep the artwork and live text separate. An attachment-only header is placed first.
export function brandedPayload(e:EmbedBuilder,allowAttachments=true){
  const kind=banners.get(e);
  if(kind&&allowAttachments){
    try{
      const file=panelArtwork(kind);
      if(file)return {embeds:[new EmbedBuilder().setImage('attachment://'+file.name),e],files:[file]};
    }catch{console.error('Banner indisponível:',kind);}
  }
  return {embeds:[e],files:[]};
}
export function giveawayButton(id:string,disabled=false){
  return new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:join:'+id).setLabel(disabled?'Sorteio encerrado':'Participar').setEmoji('🎉').setStyle(ButtonStyle.Primary).setDisabled(disabled));
}
export function giveawayView(row:Giveaway,count?:number,winners:string[]=row.winner?[row.winner]:[],winnerCount=1){
  const e=embed(row.closed?'🎊 Sorteio encerrado':'🎉 Sorteio aberto',row.closed?(row.winner?'Parabéns ao vencedor!':'Não houve participantes.'):'Inscrições abertas. Boa sorte a todos!','sorteio');
  e.addFields({name:'🎁 Prêmio',value:escapeMarkdown(row.prize)},{name:'👤 Organizador',value:'<@'+row.host_id+'>',inline:true},{name:'🕒 Encerramento',value:'<t:'+Math.floor(row.ends_at/1000)+':f>\n<t:'+Math.floor(row.ends_at/1000)+':R>',inline:true});
  if(count!==undefined)e.addFields({name:'👥 Participantes',value:String(count),inline:true});
  e.addFields({name:'🏆 Vencedores previstos',value:String(winnerCount),inline:true});
  if(row.closed)e.addFields({name:'🏆 Vencedores',value:winners.length?winners.map(x=>'<@'+x+'>').join(', '):'Nenhum participante'});
  else e.addFields({name:'Como participar sem botão',value:'`.participar '+row.id+'`'});
  return e.setFooter({text:'Nyvox • Código: '+row.id});
}

export function brandedContainerPayload(e:EmbedBuilder,allowAttachments=true,rows:NonNullable<MessageCreateOptions['components']>=[]){
 const kind=banners.get(e),file=kind&&allowAttachments?panelArtwork(kind):undefined;
 return {...containerPayload([e],rows,{banner:file?'attachment://'+file.name:undefined}),files:file?[file]:[]};
}

/** Reuse the existing attachment rather than uploading the banner on every participant update. */
export function giveawayUpdatePayload(message:Pick<Message,'flags'|'attachments'|'embeds'>,view:EmbedBuilder,id:string,closed=false){
 const rows=[giveawayButton(id,closed)];
 if(message.flags.has(MessageFlags.IsComponentsV2)){
  const artwork=message.attachments.find(a=>/^sorteio-nyvox\.(?:png|jpg)$/.test(a.name));
  return containerPayload([view],rows,{banner:artwork?'attachment://'+artwork.name:undefined});
 }
 const header=message.embeds.length>1&&message.embeds[0].image?message.embeds[0].toJSON():undefined;
 return {embeds:header?[header,view]:[view],components:rows,allowedMentions:{parse:[] as []}};
}
