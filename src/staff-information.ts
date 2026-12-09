import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelType,ContainerBuilder,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import type {Message,ButtonInteraction,TextChannel} from 'discord.js';
import {panelText,panelSeparator} from './panel-style.ts';
import {authorizePanelPublication,teamUserIds} from './owners.ts';
import {removeInvocation} from './command-cleanup.ts';
import {RuleError} from './economy.ts';

const prefix='nyvox:staffinfo:',noMentions={parse:[] as []};
const color=0x8b5cf6;
export function staffInfoCommandName(content:string){return /^\.\s*informacoes(?:\s|$)/i.test(content.normalize('NFD').replace(/[\u0300-\u036f]/g,''));}
const exactCommand=(content:string)=>/^\.\s*informacoes\s*$/i.test(content.normalize('NFD').replace(/[\u0300-\u036f]/g,''));
type Blocked=(g:string,c:string)=>boolean;
function isPrivate(c:TextChannel){const p=c.permissionsFor(c.guild.roles.everyone);return Boolean(p&&!p.has(P.ViewChannel));}
function base(title:string){return new ContainerBuilder().setAccentColor(color).addTextDisplayComponents(panelText('## '+title));}
function payload(c:ContainerBuilder){return {components:[c],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};}
function part(c:ContainerBuilder,body:string){return c.addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText(body));}
export function staffInfoPanel(){
 const c=base('INFORMAÇÕES | VEXORA™');
 c.addTextDisplayComponents(panelText('Consulte a tabela de punições e as funções de cada cargo da equipe.')).addSeparatorComponents(panelSeparator()).addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(prefix+'punicoes').setLabel('Ver punição').setStyle(ButtonStyle.Secondary),new ButtonBuilder().setCustomId(prefix+'cargos').setLabel('Cargos').setStyle(ButtonStyle.Secondary))).addTextDisplayComponents(panelText('-# A consulta é individual.'));
 return payload(c);
}
export const PUNISHMENTS=[
 {title:'🔴 Infrações graves',rows:[
 ['Conteúdo sexual explícito, exploração sexual infantil ou aliciamento','Banimento permanente'],
 ['Racismo, discriminação religiosa, apologia ao genocídio ou extremismo','Banimento permanente'],
 ['Assédio grave, bullying sistemático, ameaças ou divulgação de dados pessoais','Banimento permanente'],
 ['Divulgação grave de servidores, links ou comércio não autorizado','Banimento permanente'],
 ['Link suspeito ou golpe','Kick para caso suspeito; banimento se golpe/phishing confirmado'],
 ['Violação grave dos Termos do Discord','Banimento permanente, conforme gravidade']
 ]},
 {title:'🔴 Desrespeito a membros',rows:[['Desrespeito recorrente','Mute 3h → 7h → 12h → banimento permanente']]},
 {title:'🟠 Infrações moderadas',rows:[
 ['Referência sexual censurada','Mute 3d → 5d → 10d → banimento permanente'],
 ['Brigas e discussões','Mute 6h → 1d → 3d → banimento permanente'],
 ['Ragebait / provocação intencional','Warn → mute 1d → 3d → banimento permanente'],
 ['Comércio não autorizado leve','Warn → mute 3d → 7d → banimento permanente']
 ]},
 {title:'🟢 Infrações leves',rows:[
 ['Referência sexual não explícita','Warn → mute 3h → 1d → banimento permanente'],
 ['Flood / spam','Warn → mute 1h → 5h → 3d'],
 ['Off-topic recorrente','Warn → mute 3h → 5h → revisão pela gestão'],
 ['Divulgação leve de servidor','Warn → mute 3d → 5d → banimento permanente'],
 ['Piadas inapropriadas','Warn → mute 3h → 5h → 9h'],
 ['Divulgação leve de links','Warn → mute 3h → 5d → 7d']
 ]}
] as const;
export function punishmentInfoPanel(){
 const c=base('TABELA DE PUNIÇÕES | VEXORA™');
 c.addTextDisplayComponents(panelText('As ocorrências seguem a ordem indicada. Avalie o contexto, a intenção e o histórico antes de punir.'));
 for(const group of PUNISHMENTS)part(c,'### '+group.title+'\n'+group.rows.map(([name,penalty])=>'**'+name+'**\n> '+penalty).join('\n'));
 part(c,'-# Warn = advertência • Mute = restrição temporária • Kick = expulsão • Ban = banimento. h = horas; d = dias.\n-# Registre motivo e evidências nos logs. Em casos graves ou duvidosos, consulte um superior. Não aplique punições automaticamente. Denuncie violações graves ao Discord sem redistribuir conteúdo ilegal.');
 return payload(c);
}
export const ROLE_GROUPS=[
 {title:'Cargos de Staff',roles:[
 ['Helper','Responde dúvidas dos membros no chat de ajuda e orienta sobre o servidor.'],
 ['Suporte','Atende os membros por meio dos tickets, encaminhando casos que exigem outra área.'],
 ['Moderador','Modera os chats e calls, utiliza os comandos do bot conforme a tabela de punições e ajuda a manter um ambiente saudável.']
 ]},
 {title:'Cargos de Gestão',roles:[
 ['Head Moderador','Organiza e orienta a moderação, corrige erros, acompanha o desempenho e intervém quando necessário. Chefe direto de Helpers, Suportes e Moderadores.'],
 ['Supervisor','Acompanha a equipe, revisa relatórios e registros de moderação, identifica problemas e propõe melhorias. Chefe direto dos Head Moderadores.'],
 ['Administrador','Administra o servidor, resolve problemas da equipe, coordena eventos e auxilia nas decisões operacionais.'],
 ['Overseer','Supervisiona as ações da gestão, acompanha casos complexos e encaminha decisões que exigem a direção.']
 ]},
 {title:'Cargos da Direção',roles:[
 ['Infinity','Cargo de confiança da direção. Atribuições específicas são definidas pela liderança.'],
 ['Manager','Coordena toda a staff e a operação do servidor. Deve ser procurado quando os responsáveis anteriores não conseguirem resolver o assunto.'],
 ['Executive','Acompanha a direção, organiza decisões estratégicas e supervisiona projetos e o desempenho da gestão.'],
 ['Co-Leader','Auxilia os Leaders na liderança geral, coordena a direção e supervisiona projetos, eventos e o desenvolvimento da comunidade.']
 ]}
] as const;
export function rolesInfoPanel(ids:readonly string[]=teamUserIds()){
 const c=base('HIERARQUIA DE CARGOS | VEXORA™');
 for(const group of ROLE_GROUPS)part(c,'### '+group.title+'\n'+group.roles.map(([name,body])=>'**'+name+'**\n'+body).join('\n\n'));
 const leaders=ids.filter(id=>/^\d{17,20}$/.test(id)).map(id=>'<@'+id+'>').join(', ');
 part(c,'**Leaders**'+(leaders?' ('+leaders+')':'')+'\nResponsáveis pela criação, liderança geral e desenvolvimento da Vexora. Definem as diretrizes, acompanham os projetos e tomam as decisões finais do servidor.');
 part(c,'-# Staff e Gestão identificam os grupos da equipe. Respeite a hierarquia e procure primeiro o responsável direto.');
 return payload(c);
}
export async function staffInfoCommand(m:Message<true>,blocked:Blocked,audit:(id:string,g:string,u:string,action:string)=>void){
 if(!staffInfoCommandName(m.content.trim()))return false;
 try{
 authorizePanelPublication(m.author.id,m.member?.permissions.has(P.ManageGuild)??false);
 if(!exactCommand(m.content.trim()))throw new RuleError('Use .informações sem argumentos.');
 const c=m.channel;if(c.type!==ChannelType.GuildText||blocked(m.guildId,c.id)||!isPrivate(c))throw new RuleError('Publique as informações em um canal privado da staff.');
 const me=m.guild.members.me??await m.guild.members.fetchMe();
 if(!m.deletable||!c.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ManageMessages]))throw new RuleError('Conceda ao Nyvox Ver canal, Enviar mensagens e Gerenciar mensagens.');
 await c.send({...staffInfoPanel(),nonce:m.id,enforceNonce:true});
 audit(m.id,m.guildId,m.author.id,'Painel de informações da staff publicado');
 if(!await removeInvocation(m))await m.author.send({content:'Painel publicado, mas não consegui apagar o comando.',allowedMentions:noMentions}).catch(()=>{});
 }catch(e){await m.author.send({content:e instanceof RuleError?e.message:'Não foi possível publicar as informações.',allowedMentions:noMentions}).catch(()=>{});}
 return true;
}
export async function staffInfoInteraction(i:ButtonInteraction,blocked:Blocked){
 if(!i.customId.startsWith(prefix))return false;
 try{
 if(!i.inCachedGuild()||i.user.bot||i.channel?.type!==ChannelType.GuildText||blocked(i.guildId,i.channelId)||!isPrivate(i.channel)||!i.memberPermissions.has(P.ViewChannel)||i.message.author.id!==i.client.user.id)throw new RuleError('Use o painel de informações em um canal privado da staff.');
 const kind=i.customId.slice(prefix.length);
 const p=kind==='punicoes'?punishmentInfoPanel():kind==='cargos'?rolesInfoPanel():null;
 if(!p)throw new RuleError('Opção inválida.');
 await i.reply({...p,flags:MessageFlags.IsComponentsV2|MessageFlags.Ephemeral});
 }catch(e){if(!i.replied&&!i.deferred)await i.reply({content:e instanceof RuleError?e.message:'Não foi possível consultar as informações.',flags:MessageFlags.Ephemeral,allowedMentions:noMentions}).catch(()=>{});}
 return true;
}
