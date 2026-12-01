import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import type { ChatInputCommandInteraction } from 'discord.js';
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

export async function execute(i:ChatInputCommandInteraction, db:Economy) {
  if (!i.guildId) throw new RuleError('Use este comando em um servidor.');
  const g=i.guildId, u=i.user.id;
  const target = () => i.options.getUser('usuario') ?? i.user;
  const send = async (title:string, description:string) => {
    await i.reply({embeds:[embed(title,description)],allowedMentions:{parse:[]}});
  };
  switch(i.commandName) {
    case 'ajuda': return send('Comandos',definitions.map(d=>`**/${d.name}** — ${d.description}`).join('\n'));
    case 'ping': return send('Conexão',`Gateway: ${i.client.ws.ping} ms`);
    case 'saldo': { const t=target(); return send('Carteira',`<@${t.id}> possui **${fmt(db.profile(g,t.id).balance)} moedas**.`); }
    case 'daily': { const result=db.daily(g,u); return send('Recompensa diária',result.ok?`Você recebeu **${DAILY_REWARD} moedas**! Próximo resgate <t:${Math.floor(result.next/1000)}:R>.`:`Você já resgatou. Volte <t:${Math.floor(result.next/1000)}:R>.`); }
    case 'pagar': {const t=i.options.getUser('usuario',true), n=i.options.getInteger('valor',true); if(t.bot) throw new RuleError('Não é possível transferir moedas para bots.'); db.transfer(g,u,t.id,n,i.id); return send('Transferência concluída',`<@${u}> enviou **${fmt(n)} moedas** para <@${t.id}>.`);}
    case 'ranking': return send('Ranking do servidor',db.ranking(g).map((r,j)=>`**${j+1}.** <@${r.user_id}> — ${fmt(r.balance)} moedas`).join('\n') || 'Ainda não há participantes com saldo.');
    case 'perfil': {const t=target(),p=db.profile(g,t.id); return i.reply({embeds:[embed('Perfil',`<@${t.id}>\n**Moedas:** ${fmt(p.balance)}\n**Badge:** ${badge(p.badge)}\n**Coleção:** ${db.inventory(g,t.id).length} itens`).setThumbnail(t.displayAvatarURL())],allowedMentions:{parse:[]}});}
    case 'loja': return send('Loja de badges',SHOP.map(x=>`**${x.name}** — ${fmt(x.price)} moedas`).join('\n')+'\n\nUse /comprar para adquirir um badge.');
    case 'comprar': {const item=db.buy(g,u,i.options.getString('item',true),i.id); return send('Compra concluída',`${item.name} foi adicionado ao seu inventário e equipado.`);}
    case 'inventario': return send('Seu inventário',db.inventory(g,u).map(x=>badge(x)).join('\n') || 'Você ainda não possui badges.');
    case 'equipar': {const id=i.options.getString('item',true); db.equip(g,u,id); return send('Perfil atualizado',`Você equipou ${badge(id)}.`);}
    case 'jokenpo': {const plays=['pedra','papel','tesoura'];const p=plays.indexOf(i.options.getString('jogada',true));if(p<0)throw new RuleError('Jogada inválida.');const b=randomInt(3);return send('Jokenpô',`Você: **${plays[p]}**\nBot: **${plays[b]}**\n\n${p===b?'Empate!':(p-b+3)%3===1?'Você venceu!':'O bot venceu!'}`);}
    case 'dado': return send('🎲 Dado',`Resultado: **${randomInt(1,7)}**`);
    default: throw new RuleError('Comando desconhecido. Registre os comandos novamente.');
  }
}
