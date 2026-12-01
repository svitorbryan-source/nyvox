import { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits, escapeMarkdown } from 'discord.js';
import type { ChatInputCommandInteraction, User } from 'discord.js';
import { Giveaways } from './giveaways.ts';
import { randomInt } from 'node:crypto';
import { Economy, SHOP, DAILY_REWARD, RuleError } from './economy.ts';

const command = (name:string,description:string) => new SlashCommandBuilder().setName(name).setDescription(description).setDMPermission(false);
const options = SHOP.map(x => ({ name:x.name, value:x.id }));
export const definitions = [
  command('ajuda','Conheça os comandos do bot'),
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
  command('sorteio','Crie um sorteio gratuito').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).addIntegerOption(o=>o.setName('minutos').setDescription('Duração em minutos').setRequired(true).setMinValue(1).setMaxValue(10080)).addStringOption(o=>o.setName('premio').setDescription('Prêmio simbólico, sem cobrança').setRequired(true).setMaxLength(100)),
  command('participar','Participe gratuitamente de um sorteio').addStringOption(o=>o.setName('codigo').setDescription('Código do sorteio').setRequired(true).setMaxLength(20)),
  command('sorteios','Consulte um sorteio pelo código').addStringOption(o=>o.setName('codigo').setDescription('Código do sorteio').setRequired(true).setMaxLength(20)),
];
const fmt = (v:number) => v.toLocaleString('pt-BR');
const badge = (id:string|null) => SHOP.find(x=>x.id===id)?.name ?? 'Nenhum';
export const embed = (title:string, description:string) => new EmbedBuilder().setColor(0x8B5CF6).setAuthor({name:'NYVOX • seu servidor, novas possibilidades'}).setTitle(title).setDescription(description).setFooter({text:'Nyvox • Economia virtual sem valor monetário'}).setTimestamp();

type CommandContext = {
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
  prize?:string;
  code?:string;
  channelId:string;
  canManageGuild:boolean;
  reply: (embed: EmbedBuilder) => Promise<unknown>;
};
export async function execute(i:ChatInputCommandInteraction, db:Economy, giveaways:Giveaways) {
  if (!i.guildId) throw new RuleError('Use este comando em um servidor.');
  return runCommand({
    guildId:i.guildId,user:i.user,id:i.id,commandName:i.commandName,ping:i.client.ws.ping,
    target:i.options.getUser('usuario') ?? undefined,
    channelId:i.channelId,canManageGuild:i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)??false,
    minutes:i.options.getInteger('minutos')??undefined,prize:i.options.getString('premio')??undefined,code:i.options.getString('codigo')??undefined,
    amount:i.options.getInteger('valor') ?? undefined,
    item:i.options.getString('item') ?? undefined,
    play:i.options.getString('jogada') ?? undefined,
    reply:embed=>i.reply({embeds:[embed],allowedMentions:{parse:[]}}),
  },db,giveaways);
}
export async function runCommand(i:CommandContext, db:Economy, giveaways:Giveaways) {
  const g=i.guildId, u=i.user.id;
  const target = () => i.target ?? i.user;
  const send = (title:string, description:string) => i.reply(embed(title,description));
  switch(i.commandName) {
    case 'ajuda': return send('Comandos',definitions.map(d=>`**/${d.name}** · \`n.${d.name}\` — ${d.description}`).join('\n'));
    case 'ping': return send('Conexão',`Gateway: ${i.ping} ms`);
    case 'saldo': { const t=target(); return send('Carteira',`<@${t.id}> possui **${fmt(db.profile(g,t.id).balance)} moedas**.`); }
    case 'daily': { const result=db.daily(g,u); return send('Recompensa diária',result.ok?`Você recebeu **${DAILY_REWARD} moedas**! Próximo resgate <t:${Math.floor(result.next/1000)}:R>.`:`Você já resgatou. Volte <t:${Math.floor(result.next/1000)}:R>.`); }
    case 'pagar': {const t=i.target, n=i.amount; if(!t || n===undefined) throw new RuleError('Use n.pagar @usuario valor.'); if(t.bot) throw new RuleError('Não é possível transferir moedas para bots.'); db.transfer(g,u,t.id,n,i.id); return send('Transferência concluída',`<@${u}> enviou **${fmt(n)} moedas** para <@${t.id}>.`);}
    case 'ranking': return send('Ranking do servidor',db.ranking(g).map((r,j)=>`**${j+1}.** <@${r.user_id}> — ${fmt(r.balance)} moedas`).join('\n') || 'Ainda não há participantes com saldo.');
    case 'perfil': {const t=target(),p=db.profile(g,t.id); return i.reply(embed('Perfil',`<@${t.id}>\n**Moedas:** ${fmt(p.balance)}\n**Badge:** ${badge(p.badge)}\n**Coleção:** ${db.inventory(g,t.id).length} itens`).setThumbnail(t.displayAvatarURL()));}
    case 'loja': return send('Loja de badges',SHOP.map(x=>`**${x.name}** — ${fmt(x.price)} moedas`).join('\n')+'\n\nUse /comprar ou n.comprar para adquirir um badge.');
    case 'comprar': {const item=db.buy(g,u,i.item ?? '',i.id); return send('Compra concluída',`${item.name} foi adicionado ao seu inventário e equipado.`);}
    case 'inventario': return send('Seu inventário',db.inventory(g,u).map(x=>badge(x)).join('\n') || 'Você ainda não possui badges.');
    case 'equipar': {const id=i.item ?? ''; db.equip(g,u,id); return send('Perfil atualizado',`Você equipou ${badge(id)}.`);}
    case 'jokenpo': {const plays=['pedra','papel','tesoura'];const p=plays.indexOf(i.play ?? '');if(p<0)throw new RuleError('Jogada inválida.');const b=randomInt(3);return send('Jokenpô',`Você: **${plays[p]}**\nBot: **${plays[b]}**\n\n${p===b?'Empate!':(p-b+3)%3===1?'Você venceu!':'O bot venceu!'}`);}
    case 'dado': return send('🎲 Dado',`Resultado: **${randomInt(1,7)}**`);
    case 'trabalho': case 'semanal': {
      const r=db.reward(g,u,i.commandName);
      return send(i.commandName==='trabalho'?'💼 Trabalho':'🎁 Recompensa semanal',r.ok?`Você ganhou **${r.amount} moedas**! Próximo resgate <t:${Math.floor(r.next/1000)}:R>.`:`Volte <t:${Math.floor(r.next/1000)}:R>.`);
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
      if(!i.canManageGuild)throw new RuleError('Apenas quem pode gerenciar o servidor pode criar sorteios.');
      const r=giveaways.create(g,i.channelId,u,i.id,i.prize??'',i.minutes??0);
      return send('🎉 Sorteio aberto',`**Prêmio:** ${escapeMarkdown(r.prize)}\n**Encerra:** <t:${Math.floor(r.ends_at/1000)}:R>\n**Código:** \`${r.id}\`\n\nParticipe gratuitamente com \`n.participar ${r.id}\` ou /participar. Sem apostas ou cobrança.`);
    }
    case 'participar': {
      const n=giveaways.join(g,i.code??'',u);
      return send('🎉 Participação confirmada',`Você está concorrendo! Total de participantes: **${n}**.`);
    }
    case 'sorteios': {
      const r=giveaways.get(g,i.code??'');if(!r)throw new RuleError('Sorteio não encontrado neste servidor.');
      return send('🎁 Sorteio',`**Prêmio:** ${escapeMarkdown(r.prize)}\n**Participantes:** ${giveaways.count(r.id)}\n**Status:** ${r.closed?(r.winner?'Vencedor: <@'+r.winner+'>':'Encerrado sem participantes'):'Encerra <t:'+Math.floor(r.ends_at/1000)+':R>'}`);
    }
    default: throw new RuleError('Comando desconhecido. Registre os comandos novamente.');
  }
}
