import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, escapeMarkdown } from 'discord.js';
import type { Giveaway } from './giveaways.ts';
export const embed=(title:string,description:string)=>new EmbedBuilder().setColor(0x8B5CF6).setTitle(title).setDescription(description).setFooter({text:'Nyvox'});
export function giveawayButton(id:string,disabled=false){
  return new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:join:'+id).setLabel(disabled?'Sorteio encerrado':'Participar gratuitamente').setEmoji('🎉').setStyle(ButtonStyle.Primary).setDisabled(disabled));
}
export function giveawayView(row:Giveaway,count?:number){
  const e=embed(row.closed?'🎊 Sorteio encerrado':'🎉 Sorteio aberto',row.closed?(row.winner?'Parabéns ao vencedor!':'Não houve participantes.'):'Clique no botão abaixo para participar. É grátis!');
  e.addFields({name:'🎁 Prêmio',value:escapeMarkdown(row.prize)},{name:'👤 Organizador',value:'<@'+row.host_id+'>',inline:true},{name:'🕒 Encerramento',value:'<t:'+Math.floor(row.ends_at/1000)+':f>\n<t:'+Math.floor(row.ends_at/1000)+':R>',inline:true});
  if(count!==undefined)e.addFields({name:'👥 Participantes',value:String(count),inline:true});
  if(row.closed)e.addFields({name:'🏆 Vencedor',value:row.winner?'<@'+row.winner+'>':'Nenhum participante'});
  else e.addFields({name:'Como participar sem botão',value:'`n.participar '+row.id+'`'});
  return e.setFooter({text:'Nyvox • Código: '+row.id});
}
