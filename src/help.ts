export const CATEGORIES = [
  {id:'geral',title:'Geral',items:[
    ['ajuda','Conheça os comandos','n.ajuda economia'],['ping','Verifique a conexão','n.ping'],['sobre','Conheça o Nyvox','n.sobre'],['donos','Conheça a equipe','n.donos']]},
  {id:'economia',title:'Economia',items:[
    ['saldo','Consulte a carteira','n.saldo'],['daily','100 moedas a cada 24 h','n.daily'],['trabalho','50 moedas a cada hora','n.trabalho'],['semanal','350 moedas a cada 7 dias','n.semanal'],['pagar','Transfira moedas','n.pagar @membro 100'],['ranking','Veja os maiores saldos','n.ranking']]},
  {id:'perfil',title:'Perfil e loja',items:[
    ['perfil','Veja seu perfil ou o de outro membro','n.perfil @membro'],['loja','Veja os badges disponíveis','n.loja'],['comprar','Adquira um badge','n.comprar estrela'],['inventario','Veja sua coleção','n.inventario'],['equipar','Escolha seu badge','n.equipar estrela']]},
  {id:'diversao',title:'Diversão',items:[
    ['jokenpo','Pedra, papel ou tesoura','n.jokenpo pedra'],['dado','Role um dado','n.dado'],['caraoucoroa','Adivinhe o lado da moeda','n.caraoucoroa cara'],['adivinhar','Acerte um número de 1 a 5','n.adivinhar 3']]},
  {id:'sorteios',title:'Sorteios',items:[
    ['sorteio','Crie um sorteio (donos do Nyvox)','n.sorteio 21:30 Badge especial'],['participar','Entre gratuitamente','n.participar CODIGO'],['sorteios','Liste ativos ou consulte pelo código','n.sorteios']]},
  {id:'equipe',title:'Equipe Nyvox',items:[
    ['recado','Publique um recado oficial sem mostrar o comando (donos)','n.recado Olá, comunidade!']]},
] as const;
export function normalizeCategory(value:string){return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();}
