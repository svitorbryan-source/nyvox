import {privateTextPanel,textPanelPayload,v2Edit} from './container-view.ts';
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,MessageFlags,ModalBuilder,StringSelectMenuBuilder,TextInputBuilder,TextInputStyle,escapeMarkdown} from 'discord.js';
import type {ButtonInteraction,StringSelectMenuInteraction,ModalSubmitInteraction} from 'discord.js';
import {panelHeader,panelText,panelSeparator} from './panel-style.ts';
import {RuleError} from './economy.ts';
import {projectJSON,aiAvailable} from './project-ai.ts';
import {projectZip,safeProjectPath} from './project-zip.ts';
import type {TextFile} from './project-zip.ts';

export const AUTOMATION_TYPES={
 bot:{label:'Discord Bot',description:'Bots personalizados',stack:'JavaScript/Node.js e discord.js, ou Python se solicitado. Use bot oficial e variáveis de ambiente. Inclua dependências e instruções.',example:'Bot com /ping, boas-vindas e comandos de utilidade.'},
 web:{label:'Website',description:'Sites e interfaces web',stack:'HTML, CSS e JavaScript por padrão. Use estrutura pequena, funcional e responsiva.',example:'Site de portfólio responsivo com tema escuro.'},
 roblox:{label:'Roblox Studio',description:'Scripts e sistemas em Luau',stack:'Luau para Roblox Studio. Explique onde instalar cada script. Use APIs oficiais em jogos próprios.',example:'Sistema de moedas com leaderboard para meu jogo.'},
 workflow:{label:'Automation',description:'Fluxos e tarefas automáticas',stack:'Python 3 por padrão, biblioteca padrão quando possível. Automatize tarefas locais ou APIs autorizadas.',example:'Organizar arquivos de uma pasta por extensão, com modo de simulação.'},
 scripts:{label:'Scripts',description:'Utilidades e códigos personalizados',stack:'Python 3, JavaScript ou linguagem solicitada. Inclua instruções de execução.',example:'Converter um arquivo CSV em JSON.'}
} as const;
type Kind=keyof typeof AUTOMATION_TYPES;
const kindOf=(v:string):v is Kind=>Object.hasOwn(AUTOMATION_TYPES,v);
const buttons=()=>new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:automation:create').setLabel('Criar projeto').setStyle(ButtonStyle.Primary),new ButtonBuilder().setCustomId('nyvox:automation:models').setLabel('Modelos').setStyle(ButtonStyle.Secondary),new ButtonBuilder().setCustomId('nyvox:automation:examples').setLabel('Exemplos').setStyle(ButtonStyle.Secondary));
export function automationPanel(allowBanner=true){
 const {container,files}=panelHeader('automation','Automation Builder',undefined,allowBanner);
 container.addTextDisplayComponents(panelText('Crie projetos, bots, sites e automações.')).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText(Object.values(AUTOMATION_TYPES).map(t=>'**'+t.label+'** — '+t.description).join('\n'))).addActionRowComponents(buttons());
 return {components:[container],files,flags:MessageFlags.IsComponentsV2 as const,allowedMentions:{parse:[] as []}};
}
function menu(actor:string,model:boolean){
 return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId('nyvox:automation:'+ (model?'model':'select')+':'+actor).setPlaceholder('Selecione uma ferramenta').addOptions(Object.entries(AUTOMATION_TYPES).map(([value,t])=>({label:t.label,value,description:t.description}))));
}
function modal(actor:string,kind:Kind,model:boolean){
 const t=AUTOMATION_TYPES[kind];
 const idea=new TextInputBuilder().setCustomId('idea').setLabel('Projeto (enviado à Groq; sem dados pessoais)').setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true).setPlaceholder(t.example);
 if(model)idea.setValue(t.example);
 return new ModalBuilder().setCustomId('nyvox:automation:submit:'+actor+':'+kind).setTitle(t.label).addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(idea));
}
export type AutomationProject={title:string;summary:string;files:TextFile[]};
export function parseAutomationProject(raw:unknown):AutomationProject{
 if(!raw||typeof raw!=='object')throw new RuleError('Projeto inválido.');
 const p=raw as Record<string,unknown>;
 if(typeof p.title!=='string'||!p.title.trim()||p.title.length>100||typeof p.summary!=='string'||p.summary.length>500||!Array.isArray(p.files)||p.files.length<1||p.files.length>12)throw new RuleError('Projeto inválido. Peça um projeto menor.');
 const files:TextFile[]=[];const seen=new Set<string>();let size=0;
 for(const v of p.files){
  if(!v||typeof v.path!=='string'||typeof v.content!=='string'||!safeProjectPath(v.path))throw new RuleError('Arquivo inválido no projeto.');
  const key=v.path.toLowerCase();if(seen.has(key)||[...seen].some(x=>x.startsWith(key+'/')||key.startsWith(x+'/')))throw new RuleError('Arquivos duplicados.');
  seen.add(key);size+=Buffer.byteLength(v.content);if(size>24000||v.content.includes('\0'))throw new RuleError('Projeto muito grande ou inválido.');
  if(/\b(?:[\w-]{24,}\.[\w-]{6,}\.[\w-]{20,}|sk-[\w-]{20,}|gsk_[\w-]{20,})\b/i.test(v.content))throw new RuleError('O projeto contém possíveis credenciais. Gere novamente sem segredos.');
  files.push({path:v.path,content:v.content});
 }
 if(!files.some(x=>/\.(js|mjs|cjs|ts|tsx|jsx|html|py|lua|luau|sh|ps1)$/i.test(x.path)))throw new RuleError('Nenhum arquivo de código recebido.');
 if(!seen.has('readme.md'))throw new RuleError('Instruções ausentes. Tente gerar novamente.');
 return {title:p.title.replace(/\s+/g,' ').trim(),summary:p.summary.replace(/\s+/g,' ').trim().slice(0,220),files};
}
export function automationResult(p:AutomationProject){
 const archive=projectZip(p.files);
 const list=p.files.map(x=>'• `'+x.path+'`').join('\n');
 const intro='## '+escapeMarkdown(p.title)+'\n'+escapeMarkdown(p.summary);
 const note='\n\n-# Extraia o ZIP e consulte README.md. Código gerado, não executado nem validado em ambiente real.';
 const preview=intro+'\n\n**Arquivos**\n'+list+note;
 // Keep a compact preview with headroom below Discord's 2000-character limit.
 const content=preview.length<=1700?preview:intro+'\n\n**Arquivos:** '+p.files.length+' no ZIP.'+note;
 return {content,files:[{attachment:archive,name:'nyvox-project.zip'}],components:[new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:automation:create').setLabel('Novo projeto').setStyle(ButtonStyle.Secondary))],allowedMentions:{parse:[] as []}};
}
export async function automationInteraction(i:ButtonInteraction|StringSelectMenuInteraction|ModalSubmitInteraction){
 if(!i.customId.startsWith('nyvox:automation:'))return false;
 try{
  if(!i.inGuild())throw new RuleError('Use o painel em um servidor.');
  const [, ,action,actor,kind,...rest]=i.customId.split(':');
  if(rest.length)throw new RuleError('Ação inválida.');
  if(i.isButton()&&!actor&&!kind){
   if(action==='examples'){await i.reply(privateTextPanel({content:'## Exemplos\n'+Object.values(AUTOMATION_TYPES).map(t=>'**'+t.label+'** — '+t.example).join('\n')}));return true;}
   if(action==='create'||action==='models'){await i.reply(privateTextPanel({content:action==='models'?'Escolha um modelo para personalizar.':'Selecione o tipo de projeto.',components:[menu(i.user.id,action==='models')]}));return true;}
  }
  if(i.isStringSelectMenu()&&(action==='select'||action==='model')&&actor===i.user.id&&!kind&&i.values.length===1&&kindOf(i.values[0])){
   if(!aiAvailable())throw new RuleError('Geração temporariamente indisponível.');
   await i.showModal(modal(actor,i.values[0],action==='model'));return true;
  }
  if(i.isModalSubmit()&&action==='submit'&&actor===i.user.id&&kindOf(kind??'')){
   const selected=kind as Kind;
   await i.deferReply({flags:MessageFlags.Ephemeral});
   await i.editReply({content:'Gerando seu projeto…',allowedMentions:{parse:[]}});
   const prompt='Crie um projeto inicial funcional e compacto de '+AUTOMATION_TYPES[selected].label+'. '+AUTOMATION_TYPES[selected].stack+' Retorne SOMENTE JSON com title (até 100 caracteres), summary (português, até 200), files (array de objetos path e content, até 12 arquivos de texto). Inclua README.md com instruções de configuração e execução e requisitos; inclua .env.example apenas com placeholders quando necessário. Caminhos relativos ASCII, sem diretórios ocultos, sem arquivos binários. Priorize um MVP pequeno que caiba na resposta, com todos os arquivos necessários. Não gere credenciais reais, malware, phishing, roubo de tokens, invasão, spam, evasão de controles, cheats ou automações que abusem de serviços. Se a solicitação for insegura, retorne files vazio. Não use cercas markdown em arquivos de código. Não execute nada.';
   const p=parseAutomationProject(await projectJSON(i.user.id,prompt,i.fields.getTextInputValue('idea')));
   await i.editReply(v2Edit(textPanelPayload(automationResult(p))));return true;
  }
  throw new RuleError('Ação inválida.');
 }catch(e){
  const content=e instanceof RuleError?e.message:'Não foi possível gerar o projeto. Tente novamente.';
  if(i.deferred||i.replied)await i.editReply({content,allowedMentions:{parse:[]}}).catch(()=>{});
  else await i.reply({content,flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}}).catch(()=>{});
 }
 return true;
}
