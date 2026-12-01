import {embed} from './views.ts';
export function termsView(){
  return embed('📜 Termos e políticas do Discord','Todos os membros devem cumprir os termos e políticas oficiais do Discord. Consulte os documentos completos nos links abaixo.').setColor(0x5865F2).addFields(
    {name:'Termos de Serviço',value:'Condições de utilização da plataforma, requisitos de idade, responsabilidades da conta e restrições de uso.\n[Consultar Termos de Serviço](https://discord.com/terms)'},
    {name:'Diretrizes da Comunidade',value:'Políticas de segurança e comportamento aplicáveis a usuários, servidores e aplicativos do Discord.\n[Consultar Diretrizes da Comunidade](https://discord.com/guidelines)'},
    {name:'Política de Privacidade',value:'Informações sobre coleta, utilização, armazenamento e proteção de dados pessoais.\n[Consultar Política de Privacidade](https://discord.com/privacy)'}
  ).setFooter({text:'Resumo informativo • Consulte os documentos oficiais'});
}
