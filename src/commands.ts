import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import type { ChatInputCommandInteraction, User } from 'discord.js';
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
];
const fmt = (v:number) => v.toLocaleString('pt-BR');
const badge = (id:string|null) => SHOP.find(x=>x.id===id)?.name ?? 'Nenhum';
const embed = (title:string, description:string) => new EmbedBuilder().setColor(0x8B5CF6).setTitle(title).setDescription(description).setFooter({text:'Economia virtual • Sem valor monetário'});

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
  reply: (embed: EmbedBuilder) => Promise<unknown>;
};
export async function execute(i:ChatInputCommandInteraction, db:Economy) {
  if (!i.guildId) throw new RuleError('Use este comando em um servidor.');
  return runCommand({
    guildId:i.guildId,user:i.user,id:i.id,commandName:i.commandName,ping:i.client.ws.ping,
    target:i.options.getUser('usuario') ?? undefined,
    amount:i.options.getInteger('valor') ?? undefined,
    item:i.options.getString('item') ?? undefined,
    play:i.options.getString('jogada') ?? undefined,
    reply:embed=>i.reply({embeds:[embed],allowedMentions:{parse:[]}}),
  },db);
}
export async function runCommand(i:CommandContext, db:Economy) {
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
    default: throw new RuleError('Comando desconhecido. Registre os comandos novamente.');
  }
}
