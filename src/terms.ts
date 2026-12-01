import {embed} from './views.ts';
export function termsView(){
  return embed('📜 Termos e regras do servidor','Bem-vindo à nossa comunidade! Ao participar do servidor, respeite as regras de convivência abaixo.').addFields(
    {name:'01 · Respeito e convivência',value:'Trate todos com respeito. Ofensas, preconceito, assédio, ameaças, perseguição e provocações mal-intencionadas não serão tolerados.'},
    {name:'02 · Organização dos canais',value:'Utilize cada canal para sua finalidade. Evite spam, flood, divulgação sem autorização e menções excessivas.'},
    {name:'03 · Conteúdo permitido',value:'Não compartilhe conteúdo sexual explícito, violência gráfica, material ilegal ou links maliciosos.'},
    {name:'04 · Segurança e privacidade',value:'Golpes, phishing, falsificação de identidade e exposição de dados pessoais sem consentimento são proibidos. Nunca compartilhe senhas ou códigos de verificação.'},
    {name:'05 · Sorteios e eventos',value:'Respeite as condições anunciadas em cada evento. Não manipule resultados nem use contas alternativas para obter vantagem.'},
    {name:'06 · Equipe e medidas administrativas',value:'Respeite as orientações da equipe. Infrações poderão resultar em advertência, restrição, expulsão ou banimento, conforme a gravidade. Em caso de dúvida ou contestação, procure a equipe.'},
    {name:'07 · Discord',value:'Todos devem respeitar os [Termos de Serviço](https://discord.com/terms) e as [Diretrizes da Comunidade](https://discord.com/guidelines) do Discord.'}
  ).setFooter({text:'Administração do servidor • Regras da comunidade'});
}
