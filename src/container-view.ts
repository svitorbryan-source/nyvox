import {ContainerBuilder,FileBuilder,MediaGalleryBuilder,MediaGalleryItemBuilder,SectionBuilder,ThumbnailBuilder,TextDisplayBuilder,MessageFlags,escapeMarkdown} from 'discord.js';
import type {APIEmbed,EmbedBuilder,MessageCreateOptions} from 'discord.js';
import {panelSeparator} from './panel-style.ts';
type Rows=NonNullable<MessageCreateOptions['components']>;
type Options={banner?:string;accent?:number;title?:string;description?:string;stripDescription?:boolean;keepTimestamp?:boolean};
const text=(s:string)=>new TextDisplayBuilder().setContent(s);
function split(s:string):string[]{
 const parts:string[]=[];
 while(s.length>3800){let i=s.lastIndexOf('\n',3800);if(i<100)i=3800;parts.push(s.slice(0,i));s=s.slice(i).replace(/^\n/,'');}
 if(s)parts.push(s);return parts;
}
function footerLabel(value:string|undefined){
 if(!value)return '';
 const v=value.trim();
 if(/^(?:Nyvox|Vexora)(?:\s*•\s*(?:Logs|Voz|Boas-vindas|Comunicados|Perfil|Central da staff|Atendimento privado|Central da equipe))?$/i.test(v))return '';
 if(/todos os direitos reservados|©\s*2026/i.test(v))return '';
 return v.replace(/^(?:Nyvox|Vexora)\s*•\s*/i,'');
}
export function embedContainer(input:APIEmbed|EmbedBuilder,options:Options={}){
 const e='toJSON' in input?input.toJSON():input;
 const c=new ContainerBuilder();if(options.accent!==undefined)c.setAccentColor(options.accent);
 if(options.banner)c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(options.banner)));
 const title=options.title??e.title,desc=options.stripDescription?'':options.description??e.description;
 const initial=[e.author?.name?'**'+escapeMarkdown(e.author.name)+'**':'',title?'## '+escapeMarkdown(title):'',desc??''].filter(Boolean).join('\n');
 if(initial){
  const parts=split(initial);
  if(e.thumbnail?.url)c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(text(parts.shift()!)).setThumbnailAccessory(new ThumbnailBuilder().setURL(e.thumbnail.url)));
  for(const part of parts)c.addTextDisplayComponents(text(part));
 }else if(e.thumbnail?.url)c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(e.thumbnail.url)));
 if(e.fields?.length){
  if(initial)c.addSeparatorComponents(panelSeparator());
  let buffer='';
  for(const f of e.fields){
   const line='**'+escapeMarkdown(f.name)+'**\n'+f.value;
   if(buffer.length+line.length+2>3800){for(const part of split(buffer))c.addTextDisplayComponents(text(part));buffer='';}
   buffer+=(buffer?'\n\n':'')+line;
  }
  for(const part of split(buffer))c.addTextDisplayComponents(text(part));
 }
 if(e.image?.url)c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(e.image.url)));
 const foot=footerLabel(e.footer?.text),timestamp=options.keepTimestamp&&e.timestamp?Math.floor(Date.parse(e.timestamp)/1000):undefined;
 const meta=[foot,timestamp!==undefined&&Number.isFinite(timestamp)?'<t:'+timestamp+':f>':''].filter(Boolean).join(' • ');
 if(meta)c.addTextDisplayComponents(text('-# '+meta));
 if(!options.banner&&!initial&&!e.fields?.length&&!e.image?.url&&!e.thumbnail?.url&&!meta)c.addTextDisplayComponents(text('Informações indisponíveis.'));
 return c;
}
export function containerPayload(embeds:readonly (APIEmbed|EmbedBuilder)[],rows:Rows=[],options:Options={}){
 return {components:[...embeds.map(e=>embedContainer(e,options)),...rows],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:{parse:[] as []}};
}
export function logPresentation(title:string){
 const normalized=title.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const clean=title.replace(/^[^\p{L}\p{N}]+/u,'')||title;
 if(/desban|desbloque|restaur|remocao de timeout/.test(normalized))return {title:'🔓 '+clean};
 if(/banimento|banido|canal excluido|cargo excluido/.test(normalized)&&!/simulacao/.test(normalized))return {title:'🔴 '+clean,accent:0xed4245};
 if(/criad|adicionad|atribuid|entrou|abert/.test(normalized))return {title:'🟢 '+clean};
 if(/excluid|deletad|removid|saiu|encerrad|expuls/.test(normalized))return {title:'🔴 '+clean};
 if(/editad|alterad|atualizad|renomead|mudou|movid/.test(normalized))return {title:'📝 '+clean};
 if(/warn|advertencia|silenciad|timeout|automod|bloquead|ocultad/.test(normalized))return {title:'⚠️ '+clean};
 return {title};
}

type TextPanelInput={content:string;components?:Rows;files?:{name:string;attachment:Buffer}[]};
export function textPanelPayload(p:TextPanelInput){
 const c=new ContainerBuilder();
 for(const part of split(p.content))c.addTextDisplayComponents(text(part));
 if(!p.content)c.addTextDisplayComponents(text('Informações indisponíveis.'));
 for(const file of p.files??[])c.addFileComponents(new FileBuilder().setURL('attachment://'+file.name));
 return {components:[c,...(p.components??[])],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:{parse:[] as []},...(p.files?{files:p.files}:{})};
}
export function privateTextPanel(p:TextPanelInput){
 return {...textPanelPayload(p),flags:MessageFlags.IsComponentsV2|MessageFlags.Ephemeral};
}
/** Explicitly clear legacy message content when converting an existing reply. */
export function v2Edit<T extends {components:Rows;flags:MessageFlags.IsComponentsV2}>(p:T){
 return {...p,content:null,embeds:[]};
}
export function componentText(components:readonly unknown[]):string{
 const texts:string[]=[];
 const visit=(item:unknown,depth:number)=>{
  if(depth>8||!item||typeof item!=='object')return;
  const data='toJSON' in item&&typeof item.toJSON==='function'?item.toJSON():item;
  if(!data||typeof data!=='object')return;
  const x=data as {type?:number;content?:unknown;components?:unknown[]};
  if(x.type===10&&typeof x.content==='string')texts.push(x.content);
  if(Array.isArray(x.components))for(const child of x.components)visit(child,depth+1);
 };
 for(const item of components)visit(item,0);
 return texts.join('\n');
}
