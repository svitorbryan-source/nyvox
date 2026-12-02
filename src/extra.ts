import {SlashCommandBuilder,escapeMarkdown} from 'discord.js';
import {serverPanel} from './server-tools.ts';
import {dashboardPanel} from './dashboard.ts';
import {BIOX_URL} from './biox.ts';
import {bioxPanel} from './biox-ui.ts';
import {termsView} from './terms.ts';
import {embed} from './views.ts';
import {RuleError} from './economy.ts';
import type {Economy} from './economy.ts';
import type {Giveaways} from './giveaways.ts';
import type {CommandContext} from './commands.ts';
import {ownerFor,authorizeGiveaway,authorizeSay} from './owners.ts';
import {managementMenu} from './management.ts';
import {quiz,answer,challenge,move,memory,pair} from './games.ts';
import {SOURCES,parseOffer} from './promotions.ts';
const cmd=(n:string,d:string)=>new SlashCommandBuilder().setName(n).setDescription(d).setDMPermission(false);
const amount=(n:string,d:string,max=1000000000000)=>cmd(n,d).addIntegerOption(o=>o.setName('valor').setDescription('Quantidade ou posição').setMinValue(1).setMaxValue(max).setRequired(true));
const code=(n:string,d:string)=>cmd(n,d).addStringOption(o=>o.setName('codigo').setDescription('Código opcional; sem código abre o menu').setMaxLength(20));
const target=(n:string,d:string)=>cmd(n,d).addUserOption(o=>o.setName('usuario').setDescription('Outro membro').setRequired(true));
export const extraDefinitions=[
 cmd('criarservidor','Publique o painel Criar servidor'),
 cmd('inspiraserver','Publique o painel Inspira Server'),
 cmd('dashboard','Abra seu painel web Nyvox'),
 cmd('biox','Veja a BioX vinculada a um membro').addUserOption(o=>o.setName('usuario').setDescription('Membro do servidor')),
 cmd('vincular','Vincule sua BioX com um código temporário').addStringOption(o=>o.setName('username').setDescription('Username BioX; omita para confirmar').setMinLength(3).setMaxLength(24)),
 cmd('desvincular','Remova sua conexão BioX'),
 cmd('termo','Consulte os termos e políticas oficiais do Discord'),
 cmd('notificacoes','Crie ou configure o canal oficial de ofertas'),
 cmd('say','Envie uma mensagem normal como Nyvox (equipe)').addStringOption(o=>o.setName('mensagem').setDescription('Texto da mensagem').setRequired(true).setMaxLength(1800)),
 cmd('banco','Consulte seu banco virtual'),amount('depositar','Guarde moedas'),amount('sacar','Retire moedas do banco'),
 cmd('missoes','Consulte ou resgate sua missão diária'),cmd('conquistas','Veja suas conquistas'),cmd('nivel','Veja seu nível e XP'),
 cmd('bio','Personalize seu perfil').addStringOption(o=>o.setName('mensagem').setDescription('Bio de até 160 caracteres; omita para limpar').setMaxLength(160)),
 cmd('quiz','Responda uma pergunta'),amount('resposta','Responda ao quiz',3),target('velha','Jogue com outro membro'),target('desafio','Desafie um amigo no jogo da velha'),amount('jogar','Escolha uma posição no jogo da velha',9),
 cmd('memoria','Inicie um jogo da memória'),cmd('par','Revele duas posições').addIntegerOption(o=>o.setName('valor').setDescription('Primeira posição').setMinValue(1).setMaxValue(8).setRequired(true)).addStringOption(o=>o.setName('jogada').setDescription('Segunda posição (1 a 8)').setRequired(true)),
 code('encerrar','Encerre um sorteio antecipadamente'),code('resortear','Escolha um novo vencedor'),
 cmd('promocoes','Veja as fontes oficiais de ofertas'),cmd('alertas','Configure o canal de alertas').addStringOption(o=>o.setName('jogada').setDescription('Ativar ou desativar').setRequired(true).addChoices({name:'Ativar neste canal',value:'ativar'},{name:'Desativar',value:'desativar'})),
 cmd('oferta','Publique uma oferta oficial verificada pela equipe').addStringOption(o=>o.setName('mensagem').setDescription('Link oficial seguido da descrição').setRequired(true).setMaxLength(1000)),
 cmd('painel','Painel exclusivo da equipe'),cmd('historico','Histórico das ações da equipe'),cmd('convite','Adicione o Nyvox ao seu servidor')
];
export async function extra(i:CommandContext,db:Economy,gw:Giveaways){
 const g=i.guildId,u=i.user.id,p=()=>db.progress(g,u);
 const send=(t:string,d:string)=>i.reply(embed(t,d));
 const owner=()=>{if(!ownerFor(u))throw new RuleError('Comando exclusivo dos donos do Nyvox.');};
 switch(i.commandName){
 case 'criarservidor':case 'inspiraserver':{
  if(!i.canManageGuild)throw new RuleError('Somente quem pode gerenciar este servidor pode publicar os painéis.');
  const p=serverPanel(i.commandName==='criarservidor'?'build':'inspire');return i.reply(p.embed,[p.row]);
 }
 case 'dashboard':{const p=dashboardPanel(u);return i.reply(p.embed,[p.row]);}
 case 'biox':{
  const target=i.target??i.user;if(target.bot)throw new RuleError('Bots não possuem perfil BioX vinculado.');
  const profile=await i.biox.profile(target.id);
  if(!profile)return send('🖤 BioX',target.id===u?'Crie sua identidade digital na [BioX]('+BIOX_URL+').\nUse `.vincular SEU_USERNAME` para conectar seu perfil.':'Este membro não tem um perfil público BioX vinculado.');
  const xp=db.progress(g,target.id).xp;
  return i.reply(embed('🖤 Perfil BioX','**@'+escapeMarkdown(profile.username)+'**\n✅ Perfil vinculado\n[Visualizar BioX]('+BIOX_URL+'/'+profile.username+')').setThumbnail(target.displayAvatarURL()).addFields({name:'Nível Nyvox neste servidor',value:String(Math.floor(xp/100)+1),inline:true},{name:'XP',value:String(xp),inline:true}));
 }
 case 'vincular':{
  const panel=bioxPanel(u,i.bioxUsername);
  return i.reply(panel.embed,[panel.row]);
 }
 case 'desvincular':return i.reply(embed('🔗 BioX',i.biox.unlink(u)?'Conexão e solicitações removidas.':'Nenhuma conexão ou solicitação encontrada.'));
 case 'termo':return i.reply(termsView());
 case 'notificacoes':{
  if(!i.canManageGuild&&!ownerFor(u))throw new RuleError('Somente os responsáveis pelo servidor podem configurar notificações.');
  const channel=await i.setupNotifications();db.alertChannel(g,channel);db.audit(i.id,g,u,'Canal de notificações configurado');
  return send('🔔 Notificações configuradas','Canal: <#'+channel+'>\nMonitor experimental: Xbox, Nitro, Epic e Steam. Consultas a cada 30 minutos; confira a disponibilidade na fonte oficial.\nUse .promocoes para consultar as fontes.');
 }
 case 'banco':return i.reply(embed('🏦 Banco Nyvox','Guarde suas moedas virtuais.').addFields({name:'Carteira',value:String(db.profile(g,u).balance),inline:true},{name:'Banco',value:String(p().bank),inline:true},{name:'Como usar',value:'.depositar 100 · .sacar 100'}));
 case 'depositar':case 'sacar':{const r=db.bankMove(g,u,i.amount??0,i.commandName==='depositar',i.id);return send('🏦 Operação concluída','Banco: **'+r.bank+'** moedas\nCarteira: **'+db.profile(g,u).balance+'** moedas');}
 case 'nivel':return send('✨ Nível e experiência','Nível **'+(Math.floor(p().xp/100)+1)+'** · '+p().xp+' XP\nGanhe 10 XP por atividade válida, até 20 por dia.');
 case 'bio':db.setBio(g,u,i.message??'');return send('✅ Perfil atualizado','Sua bio foi '+(i.message?'salva.':'removida.'));
 case 'missoes':{const m=db.mission(g,u);if(m.count>=5&&!m.claimed){db.claimMission(g,u);return send('🎯 Missão concluída','Você recebeu 75 moedas.');}return send('🎯 Missão diária','Realize 5 atividades válidas no servidor.\nProgresso: **'+Math.min(m.count,5)+'/5**\n'+(m.claimed?'Recompensa resgatada.':'Recompensa: 75 moedas. Use .missoes para resgatar.'));}
 case 'conquistas':{const a=db.profile(g,u);const wins=[...(a.balance+p().bank>=1000?['💰 Mil moedas']:[]),...(p().xp>=500?['✨ Nível 6']:[]),...(db.inventory(g,u).length>=3?['🎒 Colecionador']:[]),...(a.last_daily!==null?['🎁 Primeiro resgate']:[])];return send('🏅 Conquistas',wins.join('\n')||'Nenhuma conquista desbloqueada ainda.');}
 case 'quiz':return send('🧠 Quiz',quiz(g,u));
 case 'resposta':return send('🧠 Quiz',answer(g,u,i.amount??0));
 case 'velha':case 'desafio':if(!i.target||i.target.bot)throw new RuleError('Mencione outro membro, não um bot.');return send('🎮 Jogo da velha',challenge(g,u,i.target.id));
 case 'jogar':return send('🎮 Jogo da velha',move(g,u,i.amount??0));
 case 'memoria':return send('🧩 Memória',memory(g,u));
 case 'par':return send('🧩 Memória',pair(g,u,i.amount??0,Number(i.play)));
 case 'say':{const body=authorizeSay(u,i.message??'');await i.say(body);db.audit(i.id,g,u,'Mensagem .say publicada');return;}
 case 'encerrar':case 'resortear':{
  authorizeGiveaway(u);
  if(!i.code){
    const action=i.commandName;
    const rows=action==='encerrar'?gw.active(g):gw.rerollable(g);
    if(!rows.length)return send('🎁 Sorteios',action==='encerrar'?'Nenhum sorteio ativo neste servidor.':'Nenhum sorteio elegível para um novo vencedor.');
    return i.reply(embed('🎁 Gerenciar sorteios','Selecione um sorteio. Você poderá confirmar antes de aplicar a ação.'),[managementMenu(action,u,rows)]);
  }
  if(i.commandName==='encerrar'){gw.endEarly(g,i.code);db.audit(i.id,g,u,'Encerramento antecipado');return send('🎊 Sorteio','Encerramento solicitado. O resultado será anunciado automaticamente.');}
  const winner=gw.reroll(g,i.code);db.audit(i.id,g,u,'Novo vencedor');return send('🏆 Novo vencedor','Sorteio '+i.code+'\n<@'+winner+'>\nVencedores atuais: '+gw.winners(g,i.code).map(x=>'<@'+x+'>').join(', '));
 }
 case 'promocoes':return send('🎁 Promoções oficiais',SOURCES.map(([n,url])=>'['+n+']('+url+')').join('\n')+'\nConfira os termos, região e elegibilidade em cada fonte.');
 case 'alertas':{if(!i.canManageGuild&&!ownerFor(u))throw new RuleError('Apenas quem gerencia o servidor pode configurar alertas.');if(i.play==='ativar'){db.alertChannel(g,i.channelId);return send('🔔 Alertas','Este canal receberá avisos automáticos experimentais de Xbox, Nitro, Epic e Steam e ofertas publicadas pela equipe.');}if(i.play==='desativar'){db.disableAlerts(g);return send('🔕 Alertas','Alertas desativados.');}throw new RuleError('Use ativar ou desativar.');}
 case 'oferta':{owner();const offer=parseOffer(i.message??'');const channel=db.alertChannel(g);if(!channel||channel!==i.channelId)throw new RuleError('Publique no canal de alertas configurado.');await send('🎁 Oferta oficial',escapeMarkdown(offer.text)+'\n'+offer.url+'\nVerifique a elegibilidade na fonte oficial.');db.audit(i.id,g,u,'Oferta publicada');return;}
 case 'painel':{owner();const s=db.stats(g);return i.privateReply(embed('👑 Painel da equipe','Acesso autorizado.').addFields({name:'Servidores conectados',value:String(i.guildCount??1),inline:true},{name:'Membros (servidor atual)',value:String(i.memberCount??0),inline:true},{name:'Contas de economia',value:String(s.accounts),inline:true},{name:'Perfis ativos',value:String(s.profiles),inline:true},{name:'Sorteios abertos',value:String(gw.active(g).length),inline:true},{name:'Histórico',value:'.historico'}));}
 case 'historico':owner();return i.privateReply(embed('📋 Ações da equipe',db.history(g).map(r=>'<@'+r.user_id+'> · '+r.action+' · <t:'+Math.floor(Number(r.created)/1000)+':R>').join('\n')||'Nenhuma ação registrada.'));
 case 'convite':return send('💜 Adicione o Nyvox','[Adicionar ao seu servidor](https://discord.com/oauth2/authorize?client_id=1577423127619829912&scope=bot%20applications.commands&permissions=52224)');
 default:throw new RuleError('Comando desconhecido. Use .ajuda.');
 }
}
