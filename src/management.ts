import {ActionRowBuilder,StringSelectMenuBuilder,ButtonBuilder,ButtonStyle} from 'discord.js';
import type {Giveaway} from './giveaways.ts';
export type Action='encerrar'|'resortear';
export function managementMenu(action:Action,user:string,rows:Giveaway[]){
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
    .setCustomId('nyvox:manage:'+action+':'+user)
    .setPlaceholder(action==='encerrar'?'Selecione o sorteio':'Selecione um sorteio encerrado')
    .addOptions(rows.slice(0,20).map(r=>({label:r.prize.slice(0,100),value:r.id,description:'Código: '+r.id}))));
}
export function confirmManagement(action:Action,user:string,id:string){
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('nyvox:confirm:'+action+':'+user+':'+id).setLabel(action==='encerrar'?'Confirmar encerramento':'Confirmar novo vencedor').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('nyvox:cancel:'+user).setLabel('Cancelar').setStyle(ButtonStyle.Secondary));
}
