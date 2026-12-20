import {privateTextPanel} from './container-view.ts';
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,MessageFlags,ModalBuilder,StringSelectMenuBuilder,TextInputBuilder,TextInputStyle} from 'discord.js';
import type {ButtonInteraction,StringSelectMenuInteraction,ModalSubmitInteraction} from 'discord.js';
import {panelHeader,panelText,panelSeparator} from './panel-style.ts';
import {RuleError} from './economy.ts';

export const CLOUD_TYPES={
 bot:{label:'Bot Hosting',description:'Bots e automações.',intent:'bot',guide:'Configure o token do bot nas variáveis de ambiente da FadeHost. Confira o comando de inicialização.'},
 web:{label:'Web Hosting',description:'Sites e páginas web.',intent:'app',guide:'Para sites estáticos, configure a pasta de publicação e o endereço web. Cloudflare Pages é uma alternativa.'},
 app:{label:'App Hosting',description:'APIs e projetos completos.',intent:'app',guide:'Configure build, inicialização, PORT e variáveis de ambiente. Confira os limites de RAM e a conexão com o banco.'}
} as const;
type Kind=keyof typeof CLOUD_TYPES;
const isKind=(v:string):v is Kind=>Object.hasOwn(CLOUD_TYPES,v);
const ROOT='https://laplace.fadehost.com';
const link=(label:string,url:string)=>new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(url);
const button=(action:string,label:string,primary=false)=>new ButtonBuilder().setCustomId('nyvox:cloud:'+action).setLabel(label).setStyle(primary?ButtonStyle.Primary:ButtonStyle.Secondary);
export function cloudPanel(allowBanner=true,customBanner?:{name:string;attachment:Buffer}){
 const {container,files}=panelHeader('cloud','Nyvox Cloud',undefined,allowBanner,customBanner);
 container.addTextDisplayComponents(panelText('Hospede e gerencie projetos.')).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('**Serviços**\n'+Object.values(CLOUD_TYPES).map(x=>'**'+x.label+'** — '+x.description).join('\n'))).addTextDisplayComponents(panelText('-# Hospedagem por provedores externos, na sua própria conta.')).addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(button('create','Criar projeto',true),button('projects','Meus projetos'),button('status','Status')));
 return {components:[container],files,flags:MessageFlags.IsComponentsV2 as const,allowedMentions:{parse:[] as []}};
}
export function cloudRepo(value:string){
 const v=value.trim();
 const m=/^(?:https:\/\/github\.com\/)?([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38}))\/([a-zA-Z0-9_.-]{1,100})\/?$/.exec(v);
 if(!m||m[2]==='.'||m[2]==='..')throw new RuleError('Informe um repositório GitHub no formato usuario/projeto.');
 const repo=m[2].replace(/\.git$/i,'');
 if(!repo||repo==='.'||repo==='..')throw new RuleError('Repositório inválido.');
 return 'https://github.com/'+m[1]+'/'+repo;
}
export function cloudDeployURL(kind:Kind,repo:string){
 const u=new URL(ROOT+'/register');
 u.searchParams.set('intent',CLOUD_TYPES[kind].intent);
 u.searchParams.set('repo',cloudRepo(repo));
 return u.toString();
}
function select(actor:string){
 return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId('nyvox:cloud:select:'+actor).setPlaceholder('Selecione a hospedagem').addOptions(Object.entries(CLOUD_TYPES).map(([value,t])=>({value,label:t.label,description:t.description}))));
}
function modal(actor:string,kind:Kind){
 return new ModalBuilder().setTitle(CLOUD_TYPES[kind].label).setCustomId('nyvox:cloud:submit:'+actor+':'+kind).addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('repo').setLabel('Repositório GitHub (não envie tokens)').setPlaceholder('usuario/projeto').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(180)));
}
const dashboards=()=>new ActionRowBuilder<ButtonBuilder>().addComponents(link('Meus bots',ROOT+'/bots'),link('Meus apps',ROOT+'/apps'),link('Cloudflare','https://dash.cloudflare.com/'),link('Render','https://dashboard.render.com/'));
export async function cloudInteraction(i:ButtonInteraction|StringSelectMenuInteraction|ModalSubmitInteraction){
 if(!i.customId.startsWith('nyvox:cloud:'))return false;
 const reply=async(content:string,components:(ActionRowBuilder<ButtonBuilder>|ActionRowBuilder<StringSelectMenuBuilder>)[]=[])=>{await i.reply(privateTextPanel({content,components}));};
 try{
  if(!i.inGuild())throw new RuleError('Use o painel em um servidor.');
  const [,,action,actor,kind,...rest]=i.customId.split(':');
  if(rest.length)throw new RuleError('Ação inválida.');
  if(i.isButton()&&!actor&&!kind){
   if(action==='create'){await reply('Escolha o tipo de hospedagem. Use sua própria conta no provedor.',[select(i.user.id)]);return true;}
   if(action==='projects'){await reply('## Meus projetos\nAcesse sua conta para consultar projetos, logs, variáveis, iniciar, parar ou reiniciar. O Nyvox não tem acesso aos seus tokens.',[dashboards()]);return true;}
   if(action==='status'){await reply('## Status\nConsulte o estado real dos seus projetos no painel oficial. O Nyvox ainda não consulta disponibilidade, RAM ou CPU diretamente. Planos gratuitos possuem limites e podem ficar indisponíveis.',[dashboards()]);return true;}
  }
  if(i.isStringSelectMenu()&&action==='select'&&actor===i.user.id&&!kind&&i.values.length===1&&isKind(i.values[0])){await i.showModal(modal(actor,i.values[0]));return true;}
  if(i.isModalSubmit()&&action==='submit'&&actor===i.user.id&&isKind(kind??'')){
   const selected=kind as Kind,t=CLOUD_TYPES[selected],url=cloudDeployURL(selected,i.fields.getTextInputValue('repo'));
   const row=new ActionRowBuilder<ButtonBuilder>().addComponents(link('Abrir hospedagem',url));
   if(selected==='web')row.addComponents(link('Cloudflare Pages','https://pages.cloudflare.com/'));
   if(selected==='app')row.addComponents(link('Render','https://dashboard.render.com/'));
   await reply('## '+t.label+'\nSeu repositório está pronto para importar pelo link oficial. Entre na sua conta, escolha o plano gratuito se disponível e confirme a criação.\n\n'+t.guide+'\n\n-# Nenhum deploy foi executado. Não envie senhas ou tokens ao Nyvox.',[row]);return true;
  }
  throw new RuleError('Ação inválida.');
 }catch(e){
  const content=e instanceof RuleError?e.message:'Não foi possível abrir a hospedagem.';
  if(!i.replied&&!i.deferred)await reply(content).catch(()=>{});
 }
 return true;
}
