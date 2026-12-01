import {embed} from './views.ts';
export function termsView(){
  return embed('📜 Termos de uso • Nyvox','Seja bem-vindo! Para manter a comunidade segura e organizada, siga as regras abaixo.','geral').addFields(
    {name:'01 · Convivência',value:'Respeite todos os membros. Não são permitidos assédio, discriminação, ameaças, spam ou exposição de dados pessoais.'},
    {name:'02 · Uso do bot',value:'Não explore falhas, automatize comandos para obter vantagens ou tente manipular a economia e os sorteios. Informe problemas à equipe.'},
    {name:'03 · Economia virtual',value:'Moedas, XP e badges são recursos de entretenimento, sem valor monetário ou conversão em dinheiro.'},
    {name:'04 · Sorteios e ofertas',value:'Sorteios do Nyvox não exigem pagamento. Confira os requisitos e prazos de cada oferta nas fontes oficiais. Nunca compartilhe senha, token ou código de verificação.'},
    {name:'05 · Privacidade',value:'O bot mantém dados necessários para seus recursos, como IDs do Discord, saldos, XP, bios, participações e histórico de ações da equipe. Evite incluir informações pessoais na bio.'},
    {name:'06 · Regras da plataforma',value:'Respeite os [Termos do Discord](https://discord.com/terms) e as [Diretrizes da comunidade](https://discord.com/guidelines), além das regras deste servidor.'},
    {name:'Equipe',value:'Hz — Fundador\nJK e K4 — Subdonos\nDúvidas ou denúncias? Procure a equipe do servidor.'}
  ).setFooter({text:'Nyvox • Comunidade e segurança'});
}
