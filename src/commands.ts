import {containerPayload,v2Edit} from './container-view.ts';
import { SlashCommandBuilder, escapeMarkdown, MessageFlags, PermissionFlagsBits, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import type { ChatInputCommandInteraction, User, EmbedBuilder } from 'discord.js';
import type { BioxLinks } from './biox.ts';
import { notificationChannel } from './notification-channel.ts';
import {ticketDefinition} from './tickets.ts';
import {changelogDefinition} from './changelog.ts';
import {logsDefinition} from './staff-logs.ts';
import { honeypotCommandData, handleHoneypotCommand } from './honeypot.ts';
import {VERSION} from './release.ts';
import {v1Definitions,v1Names,runV1} from './v1.ts';
import { extraDefinitions, extra } from './extra.ts';
import { PUBLIC_CATEGORIES, helpView } from './help.ts';
import { TEAM, ownerFor, authorizeNotice, authorizeGiveaway } from './owners.ts';
import { embed, giveawayButton, giveawayView, brandedPayload, brandedContainerPayload } from './views.ts';
import { endTime, TIME_HELP } from './schedule.ts';
export { embed } from './views.ts';
import { Giveaways } from './giveaways.ts';
import { randomInt } from 'node:crypto';
import { Economy, SHOP, DAILY_REWARD, RuleError } from './economy.ts';

const command = (name:string,description:string) => new SlashCommandBuilder().setName(name).setDescription(description).setDMPermission(false);
const options = SHOP.map(x => ({ name:x.name, value:x.id }));
export const definitions = [
  ...extraDefinitions,
  ...v1Definitions,
  ticketDefinition,
  changelogDefinition,
  logsDefinition,
  honeypotCommandData,
  command('ajuda','Conheça os comandos do bot').addStringOption(o=>o.setName('categoria').setDescription('Escolha uma categoria').addChoices(...PUBLIC_CATEGORIES.map(c=>({name:c.title,value:c.id})))),
  command('sobre','Informações sobre o Nyvox'),
  command('donos','Conheça os donos do Nyvox'),
  command('recado','Publique um recado oficial da equipe').addStringOption(o=>o.setName('mensagem').setDescription('Texto do recado').setRequired(true).setMaxLength(1500)),
  command('ping','Consulte a latência do bot'),
  command('saldo','Confira suas moedas virtuais').addUserOption(o=>o.setName('usuario').setDescription('Outro membro')),
  command('daily','Resgate sua recompensa diária'),
  command('pagar','Transfira moedas virtuais a outro membro').addUserOption(o=>o.setName('usuario').setDescription('Destinatário').setRequired(true)).addIntegerOption(o=>o.setName('valor').setDescription('Quantidade de moedas').setMinValue(1).setMaxValue(1000000000000).setRequired(true)),
  command('ranking','Veja os dez maiores saldos do servidor'),
  command('perfil','Veja um perfil e seu badge').addUserOption(o=>o.setName('usuario').setDescription('Outro membro')),
  command('loja','Veja os badges disponíveis'),
  command('comprar','Compre um badge usando moedas virtuais').addStringOption(o=>o.setName('item').setDescription('Badge').setRequired(true).addChoices(...options)),
  command('inventario','Veja seus badges adquiridos'),
  command('equipar','Equipe um badge adquirido').addStringOption(o=>o.setName('item').setDescription('Badge').setRequired(true).addChoices(...options)),
  command('jokenpo','Jogue pedra, papel ou tesoura contra o bot').addStringOption(o=>o.setName('jogada').setDescription('Sua escolha').setRequired(true).addChoices({name:'🪨 Pedra',value:'pedra'},{name:'📄 Papel',value:'papel'},{name:'✂️ Tesoura',value:'tesoura'})),
  command('dado','Role um dado virtual de seis lados'),
  command('trabalho','Ganhe 50 moedas a cada hora'),
  command('semanal','Resgate 350 moedas por semana'),
  command('caraoucoroa','Tente acertar o lado da moeda, sem apostas').addStringOption(o=>o.setName('jogada').setDescription('Seu palpite').setRequired(true).addChoices({name:'Cara',value:'cara'},{name:'Coroa',value:'coroa'})),
  command('adivinhar','Tente acertar um número entre 1 e 5').addIntegerOption(o=>o.setName('valor').setDescription('Seu palpite').setRequired(true).setMinValue(1).setMaxValue(5)),
  command('sorteio','Solicite um evento ou configure sorteios da equipe').addStringOption(o=>o.setName('premio').setDescription('Prêmio simbólico, sem cobrança').setMaxLength(100)).addStringOption(o=>o.setName('tempo').setDescription('Ex.: 30m, 2h, 1d ou 21:30 (Brasília)').setMaxLength(12)).addIntegerOption(o=>o.setName('minutos').setDescription('Alternativa: duração em minutos').setMinValue(1).setMaxValue(10080)).addIntegerOption(o=>o.setName('vencedores').setDescription('Quantidade de vencedores').setMinValue(1).setMaxValue(10)),
  command('participar','Participe de um sorteio').addStringOption(o=>o.setName('codigo').setDescription('Código do sorteio').setRequired(true).setMaxLength(20)),
  command('sorteios','Liste sorteios ativos ou consulte pelo código').addStringOption(o=>o.setName('codigo').setDescription('Código do sorteio (opcional)').setMaxLength(20)),
];
const fmt = (v:number) => v.toLocaleString('pt-BR');
const badge = (id:string|null) => SHOP.find(x=>x.id===id)?.name ?? 'Nenhum';

export type CommandContext = {
  guildId: string;
  user: User;
  id: string;
  commandName: string;
  ping: number;
  target?: User;
  amount?: number;
  item?: string;
  play?: string;
  minutes?:number;
  time?:string;
  prize?:string;
  code?:string;
  category?:string;
  message?:string;
  channelId:string;
  bioxUsername?:string;
  biox:BioxLinks;
  winners?:number;
  canManageGuild?:boolean;
  guildCount?:number;
  memberCount?:number;
  reply: (embed: EmbedBuilder,components?:(ActionRowBuilder<ButtonBuilder>|ActionRowBuilder<StringSelectMenuBuilder>)[]) => Promise<{id:string}>;
  notice: (embed:EmbedBuilder) => Promise<unknown>;
  say: (body:string) => Promise<unknown>;
  setupNotifications: () => Promise<string>;
  privateReply: (embed:EmbedBuilder) => Promise<unknown>;
};
export async function execute(i:ChatInputCommandInteraction, db:Economy, giveaways:Giveaways, biox:BioxLinks) {
  if (!i.guildId) throw new RuleError('Use este comando em um servidor.');
  if(i.commandName==='honeypot')return handleHoneypotCommand(i);
  if(v1Names.has(i.commandName))return runV1(i,db);
  if(i.commandName==='biox')await i.deferReply();
  if(i.commandName==='vincular'||i.commandName==='desvincular')await i.deferReply({flags:MessageFlags.Ephemeral});
  return runCommand({
    guildId:i.guildId,user:i.user,id:i.id,commandName:i.commandName,ping:i.client.ws.ping,biox,bioxUsername:i.options.getString('username')??undefined,
    target:i.options.getUser('usuario') ?? undefined,
    category:i.options.getString('categoria')??undefined,message:i.options.getString('mensagem')??undefined,
    channelId:i.channelId,winners:i.options.getInteger('vencedores')??undefined,canManageGuild:i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)??false,guildCount:i.client.guilds.cache.size,memberCount:i.guild?.memberCount,
    minutes:i.options.getInteger('minutos')??undefined,time:i.options.getString('tempo')??undefined,prize:i.options.getString('premio')??undefined,code:i.options.getString('codigo')??undefined,
    amount:i.options.getInteger('valor') ?? undefined,
    item:i.options.getString('item') ?? undefined,
    play:i.options.getString('jogada') ?? undefined,
    reply:async (embed,components=[])=>{const attach=i.appPermissions?.has(PermissionFlagsBits.AttachFiles)??false;const legacy=['encerrar','resortear'].includes(i.commandName);const payload={...(legacy?{...brandedPayload(embed,attach),components}:brandedContainerPayload(embed,attach,components)),allowedMentions:{parse:[] as []}};if(i.deferred)await i.editReply(legacy?payload:v2Edit(brandedContainerPayload(embed,attach,components)));else await i.reply(payload);return i.fetchReply();},
    privateReply:embed=>i.deferred?i.editReply(v2Edit(containerPayload([embed]))):i.reply({...containerPayload([embed]),flags:MessageFlags.Ephemeral|MessageFlags.IsComponentsV2,allowedMentions:{parse:[]}}),
    setupNotifications:()=>notificationChannel(i.guild),
    say:async body=>{
      if(!i.channel?.isSendable())throw new RuleError('Não é possível publicar neste canal.');
      await i.deferReply({flags:MessageFlags.Ephemeral});
      await i.channel.send({content:body,allowedMentions:{parse:[]},flags:MessageFlags.SuppressEmbeds});
      await i.deleteReply().catch(()=>{});
    },
    notice:async embed=>{
      if(!i.channel?.isSendable())throw new RuleError('Não é possível publicar neste canal.');
      await i.deferReply({flags:MessageFlags.Ephemeral});
      await i.channel.send({...brandedContainerPayload(embed,i.appPermissions?.has(PermissionFlagsBits.AttachFiles)??false),allowedMentions:{parse:[]}});
      await i.editReply({content:'✅ Recado publicado.'});
    },
  },db,giveaways);
}
export async function runCommand(i:CommandContext, db:Economy, giveaways:Giveaways) {
  const g=i.guildId, u=i.user.id;
  const target = () => i.target ?? i.user;
  const send = (title:string, description:string) => i.reply(embed(title,description));
  switch(i.commandName) {
    case 'ajuda': {
      const p=helpView(u,i.category);
      return i.reply(p.embed,[p.row]);
    }
    case 'sobre': return i.reply(embed('Conheça o Nyvox','Economia, perfis, diversão e sorteios em um só lugar.','geral').addFields({name:'Versão',value:VERSION,inline:true},{name:'Comandos',value:String(definitions.length),inline:true},{name:'Equipe',value:'Hz · JK · K4'},{name:'Comece aqui',value:'`.ajuda` ou `/ajuda`'}));
    case 'donos': return i.reply(embed('👑 Equipe Nyvox','Conheça quem desenvolve e administra o projeto.','geral').addFields(TEAM.map(x=>({name:x.role,value:x.name,inline:true}))));
    case 'recado': {
      const notice=authorizeNotice(u,g,i.message??'');
      await i.notice(embed('📢 Comunicado Nyvox',escapeMarkdown(notice.body),'recado').setFooter({text:`Publicado por ${notice.owner.name} • ${notice.owner.role}`}).setTimestamp());db.audit(i.id,g,u,'Comunicado publicado');return;
    }
    case 'ping': return i.reply(embed('🏓 Pong!','Nyvox está online.').addFields({name:'Latência do Discord',value:i.ping>=0?Math.round(i.ping)+' ms':'Indisponível',inline:true},{name:'Versão',value:VERSION,inline:true}));
    case 'saldo': { const t=target(); return i.reply(embed('💰 Carteira',`<@${t.id}>`).setThumbnail(t.displayAvatarURL()).addFields({name:'Saldo disponível',value:`**${fmt(db.profile(g,t.id).balance)} moedas**`}).setFooter({text:'Nyvox • Moedas virtuais, sem valor monetário'})); }
    case 'daily': { const result=db.daily(g,u); return i.reply(embed('🎁 Recompensa diária',result.ok?'Recompensa resgatada com sucesso.':'Sua recompensa já foi resgatada.').addFields({name:'Recompensa',value:`${DAILY_REWARD} moedas`,inline:true},{name:'Próximo resgate',value:`<t:${Math.floor(result.next/1000)}:R>`,inline:true},{name:'Saldo atual',value:`${fmt(db.profile(g,u).balance)} moedas`})); }
    case 'pagar': {const t=i.target, n=i.amount; if(!t || n===undefined) throw new RuleError('Use .pagar @usuario valor.'); if(t.bot) throw new RuleError('Não é possível transferir moedas para bots.'); db.transfer(g,u,t.id,n,i.id); return send('✅ Transferência concluída',`<@${u}> enviou **${fmt(n)} moedas** para <@${t.id}>.`);}
    case 'ranking': return send('🏆 Ranking do servidor',db.ranking(g).map((r,j)=>`**${j+1}.** <@${r.user_id}> — ${fmt(r.balance)} moedas`).join('\n') || 'Ainda não há participantes com saldo.');
    case 'perfil': {const t=target(),p=db.profile(g,t.id),xp=db.progress(g,t.id),team=ownerFor(t.id); return i.reply(embed('👤 Perfil',`<@${t.id}>`).setThumbnail(t.displayAvatarURL()).addFields({name:'Saldo',value:`${fmt(p.balance)} moedas`,inline:true},{name:'Badge equipado',value:badge(p.badge),inline:true},{name:'Inventário',value:`${db.inventory(g,t.id).length} itens`,inline:true},{name:'Posição no ranking',value:db.position(g,t.id)?.toString()??'Sem posição',inline:true},{name:'Nível',value:String(Math.floor(xp.xp/100)+1),inline:true},{name:'Badge da equipe',value:team?team.role:'Membro',inline:true},{name:'Bio',value:xp.bio?escapeMarkdown(xp.bio):'Sem bio.'}));}
    case 'loja': return i.reply(embed('🛍️ Loja Nyvox','Personalize seu perfil com badges colecionáveis.').addFields([...SHOP].sort((a,b)=>a.price-b.price).map(x=>({name:x.name,value:`${fmt(x.price)} moedas · \`.comprar ${x.id}\``}))).setFooter({text:'Nyvox • Moedas virtuais, sem valor monetário'}));
    case 'comprar': {const item=db.buy(g,u,i.item ?? '',i.id); return send('✅ Compra concluída',`${item.name} foi adicionado ao seu inventário e equipado.`);}
    case 'inventario': return send('🎒 Seu inventário',db.inventory(g,u).map(x=>badge(x)).join('\n') || 'Você ainda não possui badges.');
    case 'equipar': {const id=i.item ?? ''; db.equip(g,u,id); return send('✅ Perfil atualizado',`Você equipou ${badge(id)}.`);}
    case 'jokenpo': {const plays=['pedra','papel','tesoura'];const p=plays.indexOf(i.play ?? '');if(p<0)throw new RuleError('Jogada inválida.');const b=randomInt(3);return send('✊ Jokenpô',`Você: **${plays[p]}**\nBot: **${plays[b]}**\n\n${p===b?'Empate!':(p-b+3)%3===1?'Você venceu!':'O bot venceu!'}`);}
    case 'dado': return send('🎲 Dado',`Resultado: **${randomInt(1,7)}**`);
    case 'trabalho': case 'semanal': {
      const r=db.reward(g,u,i.commandName);
      return i.reply(embed(i.commandName==='trabalho'?'💼 Trabalho':'🎁 Recompensa semanal',r.ok?'Recompensa recebida.':'Recompensa ainda indisponível.').addFields({name:'Recompensa',value:`${r.amount} moedas`,inline:true},{name:'Próximo resgate',value:`<t:${Math.floor(r.next/1000)}:R>`,inline:true},{name:'Saldo atual',value:`${fmt(db.profile(g,u).balance)} moedas`}));
    }
    case 'caraoucoroa': {
      if(i.play!=='cara'&&i.play!=='coroa')throw new RuleError('Escolha cara ou coroa.');
      const result=randomInt(2)?'cara':'coroa';
      return send('🪙 Cara ou coroa',`Resultado: **${result}**. ${result===i.play?'Você acertou!':'Não foi dessa vez.'} Sem apostas.`);
    }
    case 'adivinhar': {
      if(!Number.isInteger(i.amount)||i.amount!<1||i.amount!>5)throw new RuleError('Escolha um número de 1 a 5.');
      const result=randomInt(1,6);
      return send('🔮 Adivinhe',`O número era **${result}**. ${result===i.amount?'Você acertou!':'Tente novamente!'}`);
    }
    case 'sorteio': {
      if(!i.prize&&i.time===undefined&&i.minutes===undefined){const buttons=new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:eventreq:open').setLabel('Solicitar evento').setStyle(ButtonStyle.Primary),new ButtonBuilder().setCustomId('nyvox:eventreq:mine').setLabel('Minhas solicitações').setStyle(ButtonStyle.Secondary));if(ownerFor(u))buttons.addComponents(new ButtonBuilder().setCustomId('nyvox:create').setLabel('Configurar sorteio').setStyle(ButtonStyle.Secondary));return i.reply(embed('✦ Nyvox Sorteios','**Eventos da comunidade**\nEnvie uma proposta de evento ou sorteio com descrição e prêmio. Os donos analisam o pedido e você recebe a decisão por DM.\n\nA participação é gratuita. A aprovação não garante a entrega automática de prêmios externos.','sorteio'),[buttons]);}
      authorizeGiveaway(u);
      if(!i.prize||(!i.time&&i.minutes===undefined))return i.reply(embed('🎉 Criar sorteio','Preencha o formulário abaixo ou use os exemplos.\n'+TIME_HELP+'\n\n`.sorteio 2h 3v Badge especial`\n`.sorteio 21:30 Badge especial`'),[new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:create').setLabel('Configurar sorteio').setStyle(ButtonStyle.Primary).setEmoji('🎁'))]);
      if(i.time&&i.minutes!==undefined)throw new RuleError('Informe apenas tempo ou minutos, não ambos.');
      const now=Date.now();
      const r=giveaways.createAt(g,i.channelId,u,i.id,i.prize,endTime(i.time??String(i.minutes),now),now,i.winners??1);
      const posted=await i.reply(giveawayView(r,0,[],giveaways.winnerCount(r.id)),[giveawayButton(r.id)]);
      giveaways.attach(r.id,posted.id);db.audit(i.id,g,u,'Sorteio criado');
      return posted;
    }
    case 'participar': {
      const n=giveaways.join(g,i.code??'',u);
      return send('🎉 Participação confirmada',`Você está concorrendo! Total de participantes: **${n}**.`);
    }
    case 'sorteios': {
      if(!i.code){
        const rows=giveaways.active(g);
        return i.reply(embed('🎁 Sorteios ativos',rows.length?'Veja os sorteios disponíveis neste servidor.':'Nenhum sorteio aberto no momento.').addFields(rows.map(r=>({name:escapeMarkdown(r.prize),value:`Encerra <t:${Math.floor(r.ends_at/1000)}:R> · ${giveaways.count(r.id)} participantes\n\`.participar ${r.id}\``}))));
      }
      const r=giveaways.get(g,i.code);if(!r)throw new RuleError('Sorteio não encontrado neste servidor.');
      return i.reply(giveawayView(r,giveaways.count(r.id),giveaways.winners(g,r.id),giveaways.winnerCount(r.id)),r.closed||r.ends_at<=Date.now()?[]:[giveawayButton(r.id)]);
    }
    default: return extra(i,db,giveaways);
  }
                                       }
      
