import {V1_GROUPS} from './v1-catalog.ts';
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
