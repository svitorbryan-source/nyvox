import {ChannelType,PermissionFlagsBits} from 'discord.js';
import type {Guild} from 'discord.js';
import {RuleError} from './economy.ts';
const busy=new Set<string>();
export async function notificationChannel(guild:Guild|null){
  if(!guild)throw new RuleError('Use este comando em um servidor.');
  if(busy.has(guild.id))throw new RuleError('O canal já está sendo configurado.');
  busy.add(guild.id);
  try{
    const me=guild.members.me??await guild.members.fetchMe();
    const channels=await guild.channels.fetch();
    const matches=[...channels.values()].filter(ch=>ch&&/notificacoes$/.test(ch.name.normalize('NFD').replace(/[\u0300-\u036f]/g,''))&&ch.type===ChannelType.GuildText);
    if(matches.length>1)throw new RuleError('Há mais de um canal chamado notificacoes. Use .alertas ativar dentro do canal desejado.');
    let channel=matches[0];
    if(!channel){
      if(!me.permissions.has(PermissionFlagsBits.ManageChannels))throw new RuleError('Crie um canal chamado notificacoes e use .alertas ativar nele, ou conceda temporariamente Gerenciar canais ao Nyvox.');
      channel=await guild.channels.create({name:'notificacoes',type:ChannelType.GuildText,topic:'Ofertas oficiais de Nitro, Epic Games, Xbox e Steam. Confira a elegibilidade e os prazos na fonte original.',reason:'Configuração de notificações solicitada pelo responsável do servidor'});
    }
    if(!channel.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))throw new RuleError('Conceda Ver canal, Enviar mensagens e Inserir links no canal de notificações e tente novamente.');
    return channel.id;
  }finally{busy.delete(guild.id);}
}
