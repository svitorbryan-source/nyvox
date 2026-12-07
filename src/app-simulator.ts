import {containerPayload,v2Edit} from './container-view.ts';
import {randomBytes} from 'node:crypto';
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,MessageFlags,ModalBuilder,StringSelectMenuBuilder,TextInputBuilder,TextInputStyle,escapeMarkdown} from 'discord.js';
import type {ButtonInteraction,StringSelectMenuInteraction,ModalSubmitInteraction} from 'discord.js';
import type {AppDraft,Block} from './app-render.ts';
import type {AppStore} from './app-store.ts';
import {RuleError} from './economy.ts';
import {appPreviewUrl} from './app-preview.ts';
type Interaction=ButtonInteraction|StringSelectMenuInteraction|ModalSubmitInteraction;
type Item={text:string;done:boolean};
type State={count:number;note:string;items:Item[]};
type Session={key:string;g:string;u:string;d:AppDraft;page:number;block:number;version:number;expires:number;states:Map<string,State>};
const sessions=new Map<string,Session>(),prefix='nyvox:appsim:';
const ttl=15*60*1000;
function prune(){for(const [k,s] of sessions)if(s.expires<=Date.now())sessions.delete(k);}
function current(s:Session){return s.d.spec.pages[s.page].blocks[s.block];}
function state(s:Session,b:Block=current(s),page=s.page,block=s.block){const k=page+':'+block;let data=s.states.get(k);if(!data){data={count:0,note:'',items:b.items.map(text=>({text,done:false}))};s.states.set(k,data);}return data;}
function id(s:Session,action:string){return prefix+s.key+':'+s.version+':'+action;}
const safe=(t:string,max=250)=>escapeMarkdown(t.length>max?t.slice(0,max-1)+'…':t).replace(/@/g,'@\u200b');
function button(s:Session,action:string,label:string,style=ButtonStyle.Secondary){return new ButtonBuilder().setCustomId(id(s,action)).setLabel(label).setStyle(style);}
function itemText(b:Block,v:State){if(b.type==='counter')return '**'+v.count+'**';if(b.type==='notes')return v.note?safe(v.note,180):'*Nenhuma anotação*';if(b.type==='tasks'||b.type==='checklist')return v.items.length?v.items.map(x=>(x.done?'☑':'☐')+' '+safe(x.text,60)).join('\n'):'*Nenhum item*';if(b.type==='list')return b.items.map(x=>'• '+safe(x,60)).join('\n');return '';}
export function simulatorView(s:Session){
 const page=s.d.spec.pages[s.page],b=current(s),v=state(s);
 const e=new EmbedBuilder().setColor(Number.parseInt(s.d.spec.accent.slice(1),16)).setTitle('📱 '+safe(s.d.name,60)).setDescription('**'+safe(page.title,28)+'**\n'+page.blocks.map((block,j)=>{
  const text=itemText(block,state(s,block,s.page,j));return '**'+safe(block.title,64)+'**'+(j===s.block?'  ·  selecionado':'')+'\n'+[safe(block.text,120),text.slice(0,380)].filter(Boolean).join('\n');
 }).join('\n\n')).setFooter({text:'Prévia no Discord • Tela '+(s.page+1)+'/'+s.d.spec.pages.length+' • Dados de teste temporários'});
 const rows:(ActionRowBuilder<ButtonBuilder>|ActionRowBuilder<StringSelectMenuBuilder>)[]=[];
 rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(id(s,'page')).setPlaceholder('Navegar pelas telas').addOptions(s.d.spec.pages.map((p,j)=>({label:p.title,value:String(j),default:j===s.page})))));
 rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(id(s,'block')).setPlaceholder('Escolher uma função').addOptions(page.blocks.map((p,j)=>({label:p.title,value:String(j),default:j===s.block})))));
 if(b.type==='counter')rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(button(s,'minus','−'),button(s,'plus','+',ButtonStyle.Primary)));
 if(b.type==='notes')rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(button(s,'write','Editar anotação',ButtonStyle.Primary)));
 if(b.type==='tasks')rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(button(s,'add','Adicionar tarefa',ButtonStyle.Primary)));
 if((b.type==='tasks'||b.type==='checklist')&&v.items.length)rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(id(s,'toggle')).setPlaceholder('Marcar ou desmarcar item').addOptions(v.items.map((x,j)=>({label:(x.done?'☑ ':'☐ ')+x.text.slice(0,90),value:String(j)})))));
 rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(button(s,'reset','Reiniciar teste'),button(s,'web','Versão completa no navegador')));
 return {embeds:[e],components:rows,allowedMentions:{parse:[] as []}};
}
export function startSimulator(g:string,u:string,d:AppDraft){
 prune();for(const [k,s] of sessions)if(s.g===g&&s.u===u)sessions.delete(k);
 if(sessions.size>=200)throw new RuleError('Muitas prévias abertas. Tente novamente mais tarde.');
 const s:Session={key:randomBytes(8).toString('hex'),g,u,d,page:0,block:0,version:1,expires:Date.now()+ttl,states:new Map()};
 sessions.set(s.key,s);return simulatorView(s);
}
function choice(value:string|undefined,max:number){if(!value||!/^\d+$/.test(value)||Number(value)>=max)throw new RuleError('Opção inválida.');return Number(value);}
export async function simulatorInteraction(i:Interaction,store:AppStore){
 if(!i.customId.startsWith(prefix))return false;
 try{
  prune();const [key,version,action,...rest]=i.customId.slice(prefix.length).split(':');const s=sessions.get(key);
  if(rest.length||!s||s.g!==i.guildId||s.u!==i.user.id)throw new RuleError('Abra sua própria prévia no App Builder.');
  if(String(s.version)!==version)throw new RuleError('Esta tela está desatualizada. Abra a prévia novamente.');
  const d=store.get(s.g,s.u,s.d.id);if(!d||d.revision!==s.d.revision){sessions.delete(key);throw new RuleError('O projeto mudou ou expirou. Abra Meus projetos.');}
  const b=current(s),v=state(s);
  if(i.isButton()&&action==='web'){const url=appPreviewUrl(s.d);await i.reply({content:'[Abrir celular virtual]('+url+')\nLink de 15 minutos. Não compartilhe.',flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}});return true;}
  if(i.isButton()&&((action==='write'&&b.type==='notes')||(action==='add'&&b.type==='tasks'))){
   if(action==='add'&&v.items.length>=12)throw new RuleError('Limite de 12 itens no teste.');
   const field=new TextInputBuilder().setCustomId('text').setLabel(action==='write'?'Anotação':'Nova tarefa').setStyle(action==='write'?TextInputStyle.Paragraph:TextInputStyle.Short).setRequired(action==='add').setMaxLength(action==='write'?500:100);
   if(action==='write'&&v.note)field.setValue(v.note);
   await i.showModal(new ModalBuilder().setTitle(action==='write'?'Editar anotação':'Adicionar tarefa').setCustomId(id(s,action==='write'?'save':'append')).addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(field)));return true;
  }
  if(i.isStringSelectMenu()&&i.values.length===1){
   if(action==='page'){s.page=choice(i.values[0],s.d.spec.pages.length);s.block=0;}
   else if(action==='block')s.block=choice(i.values[0],s.d.spec.pages[s.page].blocks.length);
   else if(action==='toggle'&&(b.type==='tasks'||b.type==='checklist')){const x=v.items[choice(i.values[0],v.items.length)];x.done=!x.done;}
   else throw new RuleError('Ação inválida.');
  }else if(i.isButton()){
   if(action==='reset'){s.states.clear();s.page=0;s.block=0;}
   else if(b.type==='counter'&&(action==='plus'||action==='minus'))v.count=Math.max(-999999,Math.min(999999,v.count+(action==='plus'?1:-1)));
   else throw new RuleError('Ação inválida.');
  }else if(i.isModalSubmit()){
   const text=i.fields.getTextInputValue('text').trim();
   if(action==='save'&&b.type==='notes'&&text.length<=500)v.note=text;
   else if(action==='append'&&b.type==='tasks'&&text&&text.length<=100&&v.items.length<12)v.items.push({text,done:false});
   else throw new RuleError('Entrada inválida.');
  }else throw new RuleError('Ação inválida.');
  s.version++;s.expires=Date.now()+ttl;const raw=simulatorView(s),payload=containerPayload(raw.embeds,raw.components);
  if(i.isModalSubmit()){if(i.isFromMessage())await i.update(v2Edit(payload));else await i.reply({...payload,flags:MessageFlags.Ephemeral|MessageFlags.IsComponentsV2});}
  else await i.update(v2Edit(payload));
 }catch(e){if(!i.replied&&!i.deferred)await i.reply({content:e instanceof RuleError?e.message:'Não foi possível atualizar a prévia.',flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}}).catch(()=>{});}
 return true;
}
