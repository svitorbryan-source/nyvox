import {containerPayload} from './container-view.ts';
import {V1_GROUPS} from './v1-catalog.ts';
import {ActionRowBuilder,StringSelectMenuBuilder,MessageFlags} from 'discord.js';
import type {Interaction} from 'discord.js';
import {embed} from './views.ts';
import {VERSION} from './release.ts';
import {RuleError} from './economy.ts';
export const CATEGORIES = [
  {id:'geral',title:'Geral',items:[
    ['ajuda','Conheça os comandos','.ajuda economia'],['ping','Verifique a conexão','.ping'],['sobre','Conheça o Nyvox','.sobre'],['donos','Conheça a equipe','.donos'],['termo','Consulte os termos oficiais do Discord','.termo']]},
  {id:'economia',title:'Economia',items:[
    ['saldo','Consulte a carteira','.saldo'],['daily','100 moedas a cada 24 h','.daily'],['trabalho','50 moedas a cada hora','.trabalho'],['semanal','350 moedas a cada 7 dias','.semanal'],['pagar','Transfira moedas','.pagar @membro 100'],['ranking','Veja os maiores saldos','.ranking']]},
  {id:'perfil',title:'Perfil e loja',items:[
    ['perfil','Veja seu perfil ou o de outro membro','.perfil @membro'],['loja','Veja os badges disponíveis','.loja'],['comprar','Adquira um badge','.comprar estrela'],['inventario','Veja sua coleção','.inventario'],['equipar','Escolha seu badge','.equipar estrela'],['dashboard','Abra seu painel web privado','.dashboard'],['biox','Abra o perfil BioX vinculado','.biox @membro'],['vincular','Abra o painel de vinculação BioX','.vincular'],['desvincular','Remova sua conexão BioX','.desvincular']]},
  {id:'diversao',title:'Diversão',items:[
    ['jokenpo','Pedra, papel ou tesoura','.jokenpo pedra'],['dado','Role um dado','.dado'],['caraoucoroa','Adivinhe o lado da moeda','.caraoucoroa cara'],['adivinhar','Acerte um número de 1 a 5','.adivinhar 3']]},
  {id:'sorteios',title:'Sorteios',items:[
    ['sorteio','Crie um sorteio (donos do Nyvox)','.sorteio 21:30 2v Badge especial'],['participar','Entre no sorteio','.participar CODIGO'],['sorteios','Liste ativos ou consulte pelo código','.sorteios']]},
  {id:'banco',title:'Banco e progresso',items:[
    ['banco','Veja suas reservas','.banco'],['depositar','Guarde moedas','.depositar 100'],['sacar','Retire moedas','.sacar 100'],['missoes','Missão diária e recompensa','.missoes'],['nivel','Nível e XP','.nivel'],['conquistas','Conquistas desbloqueadas','.conquistas'],['bio','Personalize sua bio','.bio Olá!']]},
  {id:'comunidade',title:'Comunidade',items:[
    ['afk','Marque sua ausência','.afk estudando'],['rep','Reconheça outro membro','.rep @membro'],['rankrep','Ranking de reputação','.rankrep'],['rankchat','Ranking de mensagens','.rankchat semana'],['invites','Convites, ranking e histórico privado','.invites ranking'],['aniversario','Cadastre ou remova seu aniversário','.aniversario 14/08'],['stats','Veja estatísticas do servidor','.stats'],['feedback','Abra o painel público de avaliações','.feedback'],['staffon','Consulte a equipe disponível','.staffon'],['lembrete','Receba um lembrete por DM','.lembrete 30m estudar']]},
  {id:'jogos',title:'Jogos interativos',items:[
    ['quiz','Pergunta de conhecimentos gerais','.quiz'],['resposta','Responda ao quiz','.resposta 1'],['velha','Jogo da velha','.velha @membro'],['desafio','Desafie um amigo','.desafio @membro'],['jogar','Faça sua jogada','.jogar 5'],['memoria','Jogo da memória','.memoria'],['par','Tente encontrar um par','.par 1 2']]},
  {id:'promocoes',title:'Promoções',items:[
    ['promocoes','Fontes oficiais','.promocoes'],['notificacoes','Configure o canal exclusivo de ofertas','.notificacoes'],['alertas','Configure alertas do Xbox e ofertas oficiais','.alertas ativar'],['convite','Adicione o Nyvox','.convite']]},
  {id:'servidor',title:'Server Tools',items:[['criarservidor','Publique o painel de modelos','.criarservidor']]},
  ...V1_GROUPS.map(g=>({id:g.id,title:g.title,items:g.items.map(([name,description])=>[name,description,'/'+name] as const)})),
  {id:'atendimento',title:'🎫 Atendimento',items:[['ticket','Painel, fila e status do atendimento','/ticket painel equipe:@Atendimento'],['changelog','Configure atualizações automáticas','/changelog configurar'],['logs','Configure registros administrativos','/logs configurar']]},
  {id:'equipe',title:'Equipe Nyvox',items:[
    ['say','Envie texto normal como Nyvox','.say Olá!'],['recado','Publique um recado oficial','.recado Olá, comunidade!'],['encerrar','Encerre um sorteio','.encerrar'],['resortear','Escolha outro vencedor','.resortear'],['painel','Estatísticas e ações','.painel'],['historico','Histórico da equipe','.historico'],['oferta','Publique uma oferta oficial','.oferta LINK descrição']]},
] as const;
export function normalizeCategory(value:string){return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();}

// Complete catalogue is retained for command registration tests and developer documentation.
// Public help is intentionally the same for every member, including administrators.
const restricted=new Set<string>(['say','recado','sorteio','encerrar','resortear','painel','historico','oferta','notificacoes','alertas','criarservidor','microbit','automation','cloud','rich','appbuilder','videoai','changeatualizar','economia','changelog','logs']);
const categoryTitles:Record<string,string>={comunidade:'Comunidade',geral:'Geral',economia:'Economia',perfil:'Perfil e loja',diversao:'Diversão',sorteios:'Sorteios',banco:'Banco e progresso',jogos:'Jogos interativos',promocoes:'Promoções',cidade:'Cidade RP',arsenal:'Inventário RP',utilidades:'Utilidades',aventuras:'Aventuras',atendimento:'Atendimento'};
const icons:Record<string,string>={comunidade:'💜',geral:'📌',economia:'💰',perfil:'👤',diversao:'🎲',sorteios:'🎁',banco:'🏦',jogos:'🧩',promocoes:'🔔',cidade:'🏙️',arsenal:'🎒',utilidades:'🧰',aventuras:'🎮',atendimento:'🎫'};
type HelpItem=readonly [string,string,string];
export const PUBLIC_CATEGORIES=CATEGORIES.map(c=>({
 id:c.id,title:categoryTitles[c.id]??c.title,
 items:(c.items as readonly HelpItem[]).filter(([name])=>!restricted.has(name)).map(([name,description,example]):HelpItem=>name==='ticket'?['ticket','Avalie seu atendimento após o encerramento.','/ticket avaliar nota:5']:[name,description,example])
})).filter(c=>c.items.length>0);
export function publicHelpCategory(value:string){
 return PUBLIC_CATEGORIES.find(c=>c.id===normalizeCategory(value));
}
// Group the existing public categories by what a member wants to do.
export const HELP_SECTIONS=[
 {title:'Informações e perfil',ids:['geral','perfil','utilidades','atendimento','comunidade']},
 {title:'Economia e evolução',ids:['economia','banco']},
 {title:'Jogos e roleplay',ids:['diversao','jogos','aventuras','cidade','arsenal']},
 {title:'Eventos e benefícios',ids:['sorteios','promocoes']}
] as const;
const categoryDescriptions:Record<string,string>={
 comunidade:'Reputação, atividade e ferramentas sociais',
 geral:'Informações do bot e da equipe',
 perfil:'Perfil, badges, loja e BioX',
 utilidades:'Avatares, informações e ferramentas de texto',
 atendimento:'Avaliação do atendimento',
 economia:'Moedas, recompensas e transferências',
 banco:'Reservas, XP, missões e conquistas',
 diversao:'Minigames rápidos',
 jogos:'Quiz, desafios e jogos com amigos',
 aventuras:'Atividades e recompensas virtuais',
 cidade:'Personagem, profissões e missões de RP',
 arsenal:'Equipamentos e inventário de RP',
 sorteios:'Consultar e participar de sorteios',
 promocoes:'Ofertas oficiais e convite do bot'
};
export function helpView(userId:string,category?:string){
 const c=category&&category!=='inicio'?publicHelpCategory(category):undefined;
 if(category&&category!=='inicio'&&!c)throw new RuleError('Categoria não encontrada. Use .ajuda para ver as opções.');
 const total=PUBLIC_CATEGORIES.reduce((n,g)=>n+g.items.length,0);
 const count=(n:number)=>n===1?'1 comando':n+' comandos';
 const ordered=HELP_SECTIONS.flatMap(section=>section.ids.map(id=>PUBLIC_CATEGORIES.find(g=>g.id===id)!).filter(Boolean));
 const e=c
  ?embed('🎄 Nyvox | '+c.title,categoryDescriptions[c.id]+'\n\n'+c.items.map(([,desc,example])=>'\x60'+example+'\x60\n'+desc).join('\n\n'))
  :embed('🎄 Central de ajuda','🎅 ❄️ Encontre os comandos do Nyvox por categoria. Escolha uma opção no menu abaixo. 🎁')
    .addFields(HELP_SECTIONS.map(section=>({name:section.title,value:section.ids.map(id=>PUBLIC_CATEGORIES.find(g=>g.id===id)?.title).filter(Boolean).join(' · '),inline:false})));
 e.setColor(0xb91c1c).setFooter({text:'🎄 Nyvox • Edição de Natal • V'+VERSION+' • '+(c?count(c.items.length):count(total)+' / '+PUBLIC_CATEGORIES.length+' categorias')});
 const select=new StringSelectMenuBuilder().setCustomId('nyvox:help:'+userId).setPlaceholder('🎁 Escolha uma categoria').addOptions({label:'Início',value:'inicio',emoji:'🏠',description:'Voltar à central de ajuda'},...ordered.map(g=>({label:g.title,value:g.id,description:categoryDescriptions[g.id]+' · '+count(g.items.length),emoji:icons[g.id],default:c?.id===g.id})));
 return {embed:e,row:new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select)};
}
export async function helpInteraction(i:Interaction){
 if(!i.isStringSelectMenu()||!i.customId.startsWith('nyvox:help:'))return false;
 try{
  if(!i.inGuild()||i.customId!=='nyvox:help:'+i.user.id){await i.reply({content:'Use .ajuda para abrir seu próprio menu.',flags:MessageFlags.Ephemeral});return true;}
  const p=helpView(i.user.id,i.values[0]);
  if(i.message.flags.has(MessageFlags.IsComponentsV2))await i.update(containerPayload([p.embed],[p.row]));else await i.update({embeds:[p.embed],components:[p.row],allowedMentions:{parse:[]}});
 }catch(e){await i.reply({content:e instanceof RuleError?e.message:'Não foi possível abrir a categoria. Use .ajuda novamente.',flags:MessageFlags.Ephemeral}).catch(()=>{});}
 return true;
}
