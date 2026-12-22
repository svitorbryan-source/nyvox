import {containerPayload} from './container-view.ts';
import {V1_GROUPS} from './v1-catalog.ts';
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,MessageFlags} from 'discord.js';
import type {Interaction} from 'discord.js';
import {embed} from './views.ts';
import {VERSION} from './release.ts';
import {RuleError} from './economy.ts';

export const CATEGORIES = [
 {id:'geral',title:'Geral',items:[['ajuda','Conheça os comandos','.ajuda'],['ping','Verifique a conexão','.ping'],['sobre','Conheça o Nyvox','.sobre'],['donos','Conheça a equipe','.donos'],['termo','Consulte os termos oficiais do Discord','.termo']]},
 {id:'economia',title:'Economia',items:[['saldo','Consulte a carteira','.saldo'],['daily','100 moedas a cada 24 h','.daily'],['trabalho','50 moedas a cada hora','.trabalho'],['semanal','350 moedas a cada 7 dias','.semanal'],['pagar','Transfira moedas','.pagar @membro 100'],['ranking','Veja os maiores saldos','.ranking']]},
 {id:'perfil',title:'Perfil e loja',items:[['perfil','Veja seu perfil ou o de outro membro','.perfil @membro'],['loja','Veja os badges disponíveis','.loja'],['comprar','Adquira um badge','.comprar estrela'],['inventario','Veja sua coleção','.inventario'],['equipar','Escolha seu badge','.equipar estrela'],['dashboard','Abra seu painel web privado','.dashboard'],['biox','Abra o perfil BioX vinculado','.biox @membro'],['vincular','Abra o painel de vinculação BioX','.vincular'],['desvincular','Remova sua conexão BioX','.desvincular']]},
 {id:'diversao',title:'Diversão',items:[['jokenpo','Pedra, papel ou tesoura','.jokenpo pedra'],['dado','Role um dado','.dado'],['caraoucoroa','Adivinhe o lado da moeda','.caraoucoroa cara'],['adivinhar','Acerte um número de 1 a 5','.adivinhar 3']]},
 {id:'sorteios',title:'Sorteios',items:[['sorteio','Crie um sorteio (donos do Nyvox)','.sorteio'],['participar','Entre no sorteio','.participar CODIGO'],['sorteios','Liste ativos ou consulte pelo código','.sorteios']]},
 {id:'banco',title:'Banco e progresso',items:[['banco','Veja suas reservas','.banco'],['depositar','Guarde moedas','.depositar 100'],['sacar','Retire moedas','.sacar 100'],['missoes','Missão diária e recompensa','.missoes'],['nivel','Nível e XP','.nivel'],['conquistas','Conquistas desbloqueadas','.conquistas'],['bio','Personalize sua bio','.bio Olá!']]},
 {id:'comunidade',title:'Comunidade',items:[['afk','Marque sua ausência','.afk estudando'],['rep','Reconheça outro membro','.rep @membro'],['rankrep','Ranking de reputação','.rankrep'],['rankchat','Ranking de mensagens','.rankchat semana'],['invites','Convites, ranking e histórico privado','.invites ranking'],['aniversario','Cadastre ou remova seu aniversário','.aniversario 14/08'],['stats','Veja estatísticas do servidor','.stats'],['feedback','Abra o painel público de avaliações','.feedback'],['staffon','Consulte a equipe disponível','.staffon'],['lembrete','Receba um lembrete por DM','.lembrete 30m estudar']]},
 {id:'jogos',title:'Jogos interativos',items:[['quiz','Pergunta de conhecimentos gerais','.quiz'],['resposta','Responda ao quiz','.resposta 1'],['velha','Jogo da velha','.velha @membro'],['desafio','Desafie um amigo no jogo da velha','.desafio @membro'],['jogar','Faça sua jogada','.jogar 5'],['memoria','Jogo da memória','.memoria'],['par','Tente encontrar um par','.par 1 2']]},
 {id:'promocoes',title:'Promoções',items:[['promocoes','Fontes oficiais','.promocoes'],['notificacoes','Configure o canal exclusivo de ofertas','.notificacoes'],['alertas','Configure alertas do Xbox e ofertas oficiais','.alertas ativar'],['convite','Adicione o Nyvox','.convite']]},
 {id:'servidor',title:'Ferramentas do servidor',items:[['criarservidor','Publique o painel de modelos','.criarservidor']]},
 ...V1_GROUPS.map(g=>({id:g.id,title:g.title,items:g.items.map(([name,description])=>[name,description,'/'+name] as const)})),
 {id:'atendimento',title:'Atendimento',items:[['ticket','Avalie seu atendimento após o encerramento.','/ticket avaliar nota:5'],['changelog','Configure atualizações automáticas','/changelog configurar'],['logs','Configure registros administrativos','/logs configurar']]},
 {id:'equipe',title:'Equipe Nyvox',items:[['say','Envie texto normal como Nyvox','.say Olá!'],['recado','Publique um recado oficial','.recado Olá, comunidade!'],['encerrar','Encerre um sorteio','.encerrar'],['resortear','Escolha outro vencedor','.resortear'],['painel','Estatísticas e ações','.painel'],['historico','Histórico da equipe','.historico'],['oferta','Publique uma oferta oficial','.oferta LINK descrição']]},
] as const;

export function normalizeCategory(value:string){return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();}
const restricted=new Set<string>(['say','recado','sorteio','encerrar','resortear','painel','historico','oferta','notificacoes','alertas','criarservidor','microbit','automation','cloud','rich','appbuilder','videoai','changeatualizar','economia','changelog','logs']);
const categoryTitles:Record<string,string>={comunidade:'Comunidade',geral:'Geral',economia:'Economia',perfil:'Perfil e loja',diversao:'Diversão',sorteios:'Sorteios',banco:'Banco e progresso',jogos:'Jogos interativos',promocoes:'Promoções',cidade:'Cidade RP',arsenal:'Inventário RP',utilidades:'Utilidades',aventuras:'Aventuras',atendimento:'Atendimento'};
type HelpItem=readonly [string,string,string];
export const PUBLIC_CATEGORIES=CATEGORIES.map(c=>({id:c.id,title:categoryTitles[c.id]??c.title,items:(c.items as readonly HelpItem[]).filter(([name])=>!restricted.has(name)).map(([name,description,example]):HelpItem=>[name,description,example])})).filter(c=>c.items.length>0);
export function publicHelpCategory(value:string){return PUBLIC_CATEGORIES.find(c=>c.id===normalizeCategory(value));}

export const HELP_SECTIONS=[
 {id:'economia',title:'Economia',emoji:'💰',description:'Saldo, recompensas, banco e evolução',ids:['economia','banco','cidade']},
 {id:'diversao',title:'Diversão',emoji:'🎮',description:'Minijogos, desafios e roleplay',ids:['diversao','jogos','aventuras','arsenal']},
 {id:'servidor',title:'Servidor',emoji:'🛡️',description:'Comunidade, atendimento e informações do servidor',ids:['comunidade','atendimento','servidor']},
 {id:'utilidades',title:'Utilidades',emoji:'🧰',description:'Perfil, consultas, sorteios e ferramentas gerais',ids:['geral','perfil','utilidades','sorteios','promocoes']}
] as const;
const count=(n:number)=>n===1?'1 comando':n+' comandos';
const sectionItems=(ids:readonly string[])=>ids.flatMap(id=>PUBLIC_CATEGORIES.find(g=>g.id===id)?.items??[]);
const sectionFor=(value:string)=>HELP_SECTIONS.find(s=>s.id===normalizeCategory(value)||s.ids.some(id=>id===normalizeCategory(value)));
const PAGE_SIZE=12;

export function helpView(userId:string,category?:string,page=0){
 const section=category&&category!=='inicio'?sectionFor(category):undefined;
 if(category&&category!=='inicio'&&!section)throw new RuleError('Categoria não encontrada. Use .ajuda para ver as opções.');
 const total=PUBLIC_CATEGORIES.reduce((n,g)=>n+g.items.length,0);
 const allItems=section?sectionItems(section.ids):[];
 const pages=Math.max(1,Math.ceil(allItems.length/PAGE_SIZE));
 const current=Math.min(Math.max(0,page),pages-1);
 const items=allItems.slice(current*PAGE_SIZE,(current+1)*PAGE_SIZE);
 const description=section
  ?items.map(([name,desc,example])=>'**'+example.split(' ')[0]+'** — '+desc+'\n-# Exemplo: **'+example+'**').join('\n')
  :'Escolha uma categoria para encontrar rapidamente o que procura. Cada botão abre apenas os comandos daquele assunto.\n\n**'+count(total)+' disponíveis**\n**4 categorias** para explorar.';
 const e=section?embed(section.emoji+' '+section.title,section.description+'\n\n'+description):embed('Central de ajuda',description);
 e.setFooter({text:'Nyvox • V'+VERSION+' • '+(section?count(allItems.length)+' • Página '+(current+1)+'/'+pages:count(total)+' no total')});
 const row=section
  ?new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('nyvox:help:'+userId+':inicio').setLabel('Voltar').setEmoji('↩️').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('nyvox:help:'+userId+':inicio').setLabel('Início').setEmoji('🏠').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('nyvox:help:'+userId+':'+section.id+':'+(current-1)).setLabel('Anterior').setEmoji('◀️').setStyle(ButtonStyle.Secondary).setDisabled(current===0),
    new ButtonBuilder().setCustomId('nyvox:help:'+userId+':'+section.id+':'+(current+1)).setLabel('Próxima').setEmoji('▶️').setStyle(ButtonStyle.Secondary).setDisabled(current>=pages-1)
   )
  :new ActionRowBuilder<ButtonBuilder>().addComponents(...HELP_SECTIONS.map(s=>new ButtonBuilder().setCustomId('nyvox:help:'+userId+':'+s.id+':0').setLabel(s.title).setEmoji(s.emoji).setStyle(ButtonStyle.Secondary)));
 return {embed:e,row};
}

export async function helpInteraction(i:Interaction){
 const isHelpButton=i.isButton()&&i.customId.startsWith('nyvox:help:');
 const isLegacySelect=i.isStringSelectMenu()&&i.customId.startsWith('nyvox:help:');
 if(!isHelpButton&&!isLegacySelect)return false;
 try{
  const parts=i.customId.split(':');
  const ownerId=parts[2];
  const requested=i.isButton()?parts[3]:i.isStringSelectMenu()?i.values[0]:'inicio';
  const page=i.isButton()?Number(parts[4]??0):0;
  if(!i.inGuild()||ownerId!==i.user.id){await i.reply({content:'Use .ajuda para abrir seu próprio menu.',flags:MessageFlags.Ephemeral});return true;}
  const p=helpView(i.user.id,requested,Number.isFinite(page)?page:0);
  const payload=containerPayload([p.embed],[p.row]);
  // The message is already Components V2; its flags are immutable during updates.
  const {flags:_flags,...updatePayload}=payload;
  await i.update(updatePayload);
 }catch(e){
  console.error('Nyvox ajuda: falha ao atualizar categoria:',e);
  const message=e instanceof RuleError?e.message:'Não foi possível atualizar o menu. Execute .ajuda novamente.';
  const response={content:message,flags:MessageFlags.Ephemeral};
  if(i.deferred||i.replied)await i.followUp(response).catch(()=>{});
  else await i.reply(response).catch(()=>{});
 }
 return true;
}
