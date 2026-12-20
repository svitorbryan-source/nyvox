import {privateTextPanel,textPanelPayload,v2Edit} from './container-view.ts';
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,MessageFlags,ModalBuilder,TextInputBuilder,TextInputStyle,escapeMarkdown} from 'discord.js';
import type {ButtonInteraction,ModalSubmitInteraction} from 'discord.js';
import {panelHeader,panelText,panelSeparator} from './panel-style.ts';
import {RuleError} from './economy.ts';
import {projectJSON,aiAvailable} from './project-ai.ts';
const MAKECODE='https://makecode.microbit.org/';
const link=()=>new ButtonBuilder().setLabel('MakeCode').setStyle(ButtonStyle.Link).setURL(MAKECODE);
const buttons=()=>new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:microbit:create').setLabel('Criar projeto').setStyle(ButtonStyle.Primary),new ButtonBuilder().setCustomId('nyvox:microbit:examples').setLabel('Exemplos').setStyle(ButtonStyle.Secondary),link());
export function microbitPanel(allowBanner=true,customBanner?:{name:string;attachment:Buffer}){
 const {container,files}=panelHeader('microbit','Micro Bit',undefined,allowBanner,customBanner);
 container.addTextDisplayComponents(panelText('Crie projetos para micro:bit com IA.')).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('**Projetos**\nJogos, LEDs, sensores e automações.\n-# Sem vínculo escolar ou RA.')).addActionRowComponents(buttons());
 return {components:[container],files,flags:MessageFlags.IsComponentsV2 as const,allowedMentions:{parse:[] as []}};
}
export type MicroProject={title:string;code:string;explanation:string};
export function parseMicroProject(raw:unknown):MicroProject{
 if(!raw||typeof raw!=='object')throw new RuleError('Projeto inválido.');
 const p=raw as Record<string,unknown>;
 if(typeof p.title!=='string'||typeof p.code!=='string'||typeof p.explanation!=='string'||!p.title.trim()||p.title.length>100||!p.code.trim()||p.code.length>10000||p.explanation.length>900)throw new RuleError('Projeto inválido. Tente outra descrição.');
 return {title:p.title.trim(),code:p.code.trim(),explanation:p.explanation.trim()};
}
// Keep the full source in the attachment, even when Discord cannot render it inline.
export function microProjectResult(project:MicroProject){
 const summary=project.explanation.replace(/\s+/g,' ').trim();
 const short=Array.from(summary).length>220?Array.from(summary).slice(0,217).join('').trimEnd()+'…':summary;
 const title='## '+escapeMarkdown(project.title.replace(/\s+/g,' ').trim());
 const intro=title+(short?'\n'+escapeMarkdown(short):'');
 const instructions='-# Cole o código em JavaScript no MakeCode e teste no simulador. Código não compilado.';
 const preview=intro+'\n\n**Código**\n```typescript\n'+project.code+'\n```\n'+instructions;
 const content=preview.length<=2000&&!project.code.includes('```')?preview:intro+'\n\n**Código completo:** arquivo anexo.\n'+instructions;
 return {content,files:[{attachment:Buffer.from(project.code,'utf8'),name:'microbit.ts'}],components:[new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:microbit:create').setLabel('Novo projeto').setStyle(ButtonStyle.Secondary),link())],allowedMentions:{parse:[] as []}};
}
const examples='**Coração intermitente**\n```typescript\nbasic.forever(function () {\n    basic.showIcon(IconNames.Heart)\n    basic.pause(500)\n    basic.clearScreen()\n    basic.pause(500)\n})\n```\n**Contador com botão A**\n```typescript\nlet count = 0\ninput.onButtonPressed(Button.A, function () {\n    count += 1\n    basic.showNumber(count)\n})\n```';
export async function microbitInteraction(i:ButtonInteraction|ModalSubmitInteraction){
 if(!i.customId.startsWith('nyvox:microbit:'))return false;
 try{
  if(!i.inGuild())throw new RuleError('Use o painel em um servidor.');
  if(i.isButton()&&i.customId==='nyvox:microbit:examples'){await i.reply(privateTextPanel({content:examples,components:[new ActionRowBuilder<ButtonBuilder>().addComponents(link())]}));return true;}
  if(i.isButton()&&i.customId==='nyvox:microbit:create'){
   if(!aiAvailable())throw new RuleError('Criação de projetos temporariamente indisponível. Os exemplos e o MakeCode continuam disponíveis.');
   const modal=new ModalBuilder().setCustomId('nyvox:microbit:submit:'+i.user.id).setTitle('Criar projeto micro:bit');
   modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('idea').setLabel('Ideia (enviada à Groq; sem dados pessoais)').setPlaceholder('Ex.: coração piscando a cada segundo').setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true)));
   await i.showModal(modal);return true;
  }
  if(i.isModalSubmit()&&i.customId==='nyvox:microbit:submit:'+i.user.id){
   await i.deferReply({flags:MessageFlags.Ephemeral});
   await i.editReply({content:'Gerando seu projeto…',allowedMentions:{parse:[]}});
   const project=parseMicroProject(await projectJSON(i.user.id,'Você é um tutor de micro:bit. Retorne apenas JSON com title, code, explanation. Use TypeScript/JavaScript do Microsoft MakeCode, APIs padrão micro:bit, sem dependências externas. Explique em português em uma ou duas frases, até 200 caracteres, sem repetir o código ou detalhar cada linha. Prefira código simples e curto, sem omitir partes necessárias. Não gere código perigoso, nem código para acessar contas ou sistemas. Não inclua credenciais ou dados pessoais. Não use markdown em code.',i.fields.getTextInputValue('idea')));
   await i.editReply(v2Edit(textPanelPayload(microProjectResult(project))));
   return true;
  }
  throw new RuleError('Ação inválida.');
 }catch(e){const content=e instanceof RuleError?e.message:'Não foi possível concluir o projeto.';if(i.deferred||i.replied)await i.editReply({content,allowedMentions:{parse:[]}}).catch(()=>{});else await i.reply({content,flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}}).catch(()=>{});}
 return true;
}
