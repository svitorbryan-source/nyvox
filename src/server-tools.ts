import {containerPayload,v2Edit} from './container-view.ts';
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,StringSelectMenuBuilder,ChannelType,PermissionFlagsBits,MessageFlags,escapeMarkdown,ModalBuilder,TextInputBuilder,TextInputStyle} from 'discord.js';
import type {Client,Guild,ButtonInteraction,StringSelectMenuInteraction,ModalSubmitInteraction,GuildMember,EmbedBuilder,MessageCreateOptions} from 'discord.js';
import {randomBytes} from 'node:crypto';
import {RuleError} from './economy.ts';
import {embed} from './views.ts';
import {panelHeader,panelText,panelSeparator} from './panel-style.ts';
import {projectJSON} from './project-ai.ts';
type Mode='build';
type Kind='text'|'voice';
export type Structure={groups:{name:string;channels:{name:string;kind:Kind}[]}[];roles:{name:string;color:number}[]};
const g=(name:string,text:string[],voice:string[]=[])=>({name,channels:[...text.map(name=>({name,kind:'text' as const})),...voice.map(name=>({name,kind:'voice' as const}))]});
const r=(name:string,color:number)=>({name,color});
export const MODELS={
 comunidade:{name:'Comunidade',emoji:'💬',description:'Conversa, eventos e novas amizades',structure:{groups:[g('📌 INFORMAÇÕES',['📜・regras','📢・anúncios','👋・boas-vindas']),g('💬 COMUNIDADE',['💬・chat','📷・mídia','🤖・comandos'],['🔊・Geral','🎵・Música']),g('🎉 EVENTOS',['🎁・sorteios','📅・eventos'])],roles:[r('💜 Membro',0x9b72f2),r('✨ VIP',0xf0b232)]}},
 mercado:{name:'Mercado e loja',emoji:'🛍️',description:'Catálogo, planos e avaliações',structure:{groups:[g('📌 INFORMAÇÕES',['📜・regras','📢・anúncios']),g('🛍️ MERCADO',['🛒・produtos','💎・planos','📋・pedidos','⭐・avaliações']),g('💬 COMUNIDADE',['💬・chat','🎁・sorteios','🤖・comandos'],['🔊・Geral'])],roles:[r('🛍️ Cliente',0x9b72f2),r('💎 VIP',0x52c7df)]}},
 gaming:{name:'Gaming',emoji:'🎮',description:'Times, partidas e clipes',structure:{groups:[g('📌 INFORMAÇÕES',['📜・regras','📢・anúncios']),g('🎮 GAMING',['💬・chat','🎯・procurar-time','📸・clipes','🏆・campeonatos'],['🎮・Squad 1','🎮・Squad 2']),g('☕ SOCIAL',['🤖・comandos'],['🔊・Geral'])],roles:[r('🎮 Gamer',0x57f287),r('🏆 Competidor',0xfee75c)]}},
 dev:{name:'Programação',emoji:'💻',description:'Projetos, estudos e colaboração',structure:{groups:[g('📌 INFORMAÇÕES',['📜・regras','📢・anúncios']),g('💻 DESENVOLVIMENTO',['💬・chat','🛠️・projetos','❓・dúvidas','📚・recursos'],['💻・Coworking']),g('☕ SOCIAL',['🤖・comandos'],['🔊・Geral'])],roles:[r('💻 Developer',0x5865f2),r('📚 Estudante',0x9b72f2)]}},
 rp:{name:'Roleplay',emoji:'🎭',description:'Personagens, histórias e cenas',structure:{groups:[g('📌 INFORMAÇÕES',['📜・regras','📢・anúncios']),g('🎭 ROLEPLAY',['📝・personagens','📖・história','🎬・cenas'],['🎭・Cena 1','🎭・Cena 2']),g('💬 SOCIAL',['💬・chat','🤖・comandos'],['🔊・Geral'])],roles:[r('🎭 Personagem',0x9b72f2),r('📖 Narrador',0xfee75c)]}},
 criadores:{name:'Criadores de conteúdo',emoji:'🎥',description:'Lives, vídeos, novidades e fãs',structure:{groups:[g('📌 INFORMAÇÕES',['📜・regras','📢・anúncios','👋・boas-vindas']),g('🎥 CONTEÚDO',['🔴・lives','🎬・vídeos','📸・clipes','💡・ideias']),g('💬 COMUNIDADE',['💬・chat','🎨・artes','🎁・sorteios','🤖・comandos'],['🔊・Geral','🎙️・Bate-papo','🎵・Música']),g('🤝 APOIO',['💜・apoiadores','❓・ajuda'])],roles:[r('Criador',0xeb459e),r('Editor',0x5865f2),r('Apoiador',0xf0b232),r('Inscrito',0x57f287)]}},
 estudos:{name:'Estudos',emoji:'📚',description:'Turmas, materiais e salas de estudo',structure:{groups:[g('📌 INFORMAÇÕES',['📜・regras','📢・avisos','📅・agenda']),g('📚 ESTUDOS',['📖・materiais','❓・dúvidas','📝・atividades','🎯・metas'],['📚・Estudo 1','📚・Estudo 2','🔇・Concentração']),g('💬 INTERVALO',['💬・chat','🤖・comandos'],['🔊・Geral'])],roles:[r('Estudante',0x5865f2),r('Tutor',0x57f287),r('Monitor',0xfee75c)]}},
 suporte:{name:'Suporte e atendimento',emoji:'🎫',description:'Ajuda, dúvidas frequentes e feedback',structure:{groups:[g('📌 INFORMAÇÕES',['📜・regras','📢・avisos','📚・central-de-ajuda']),g('🎫 ATENDIMENTO',['❓・dúvidas','🎫・abrir-ticket','💡・sugestões','⭐・avaliações']),g('💬 COMUNIDADE',['💬・chat','🤖・comandos'],['🔊・Geral'])],roles:[r('Membro',0x9b72f2),r('Suporte',0x57f287),r('Cliente',0x52c7df)]}},
 esports:{name:'Equipe competitiva',emoji:'🏆',description:'Treinos, campeonatos e escalações',structure:{groups:[g('📌 INFORMAÇÕES',['📜・regras','📢・anúncios','📅・calendário']),g('🏆 COMPETIÇÕES',['📋・escalações','🎯・treinos','🏆・resultados','📹・replays'],['🎮・Equipe A','🎮・Equipe B','🎙️・Reunião']),g('💬 SOCIAL',['💬・chat','🤖・comandos'],['🔊・Geral'])],roles:[r('Jogador',0x57f287),r('Capitão',0xfee75c),r('Coach',0x5865f2),r('Reserva',0x99aab5)]}},
 arte:{name:'Arte e design',emoji:'🎨',description:'Portfólios, projetos e colaboração',structure:{groups:[g('📌 INFORMAÇÕES',['📜・regras','📢・anúncios']),g('🎨 CRIAÇÃO',['🖼️・portfólios','✏️・desenhos','💻・design','💡・feedback','📚・referências'],['🎨・Estúdio','💻・Coworking']),g('💬 COMUNIDADE',['💬・chat','🤖・comandos'],['🔊・Geral'])],roles:[r('Artista',0xeb459e),r('Designer',0x5865f2),r('Criador',0x9b72f2)]}},
 completo:{name:'Comunidade completa',emoji:'🌐',description:'Comunidade, eventos, mercado e atendimento',structure:{groups:[g('📌 INFORMAÇÕES',['📜・regras','📢・anúncios','👋・boas-vindas','📋・changelogs']),g('💬 COMUNIDADE',['💬・chat','🎨・artes','💡・sugestões','🤖・comandos'],['🔊・Geral','🎵・Música','🎮・Jogos']),g('🛍️ MERCADO',['🛒・produtos','💎・planos','🤝・parcerias']),g('🎫 ATENDIMENTO',['❓・ajuda','🎫・abrir-ticket','⭐・avaliações']),g('🎉 EVENTOS',['🎁・sorteios','📅・eventos'])],roles:[r('Membro',0x9b72f2),r('VIP',0xf0b232),r('Cliente',0x52c7df),r('Equipe',0x57f287),r('Parceiro',0x5865f2)]}}

} satisfies Record<string,{name:string;emoji:string;description:string;structure:Structure}>;
export function serverPanel(_mode:Mode){
 const e=embed('Server Builder','**Modelos prontos** — Estruturas por tema.\n**Personalizar** — Canais, categorias e cargos.\n**Criar com IA** — Descreva sua estrutura.');
 return {embed:e,row:new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:server:open:build').setLabel('Modelos prontos').setStyle(ButtonStyle.Primary),new ButtonBuilder().setCustomId('nyvox:server:open:custom').setLabel('Personalizar').setStyle(ButtonStyle.Secondary),new ButtonBuilder().setCustomId('nyvox:server:open:ai').setLabel('Criar com IA').setStyle(ButtonStyle.Secondary))};
}
export function serverPanelPayload(allowBanner=true){
 const {container,files}=panelHeader('server','Server Builder',undefined,allowBanner);
 container.addTextDisplayComponents(panelText('Crie e personalize seu servidor.')).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('**Modelos prontos** — Estruturas por tema.\n**Personalizar** — Categorias, canais e cargos.\n**Criar com IA** — Descreva sua estrutura.')).addActionRowComponents(serverPanel('build').row);
 return {components:[container],files,flags:MessageFlags.IsComponentsV2 as const,allowedMentions:{parse:[] as []}};
}
const LIMIT_GROUPS=5,LIMIT_CHANNELS=20,LIMIT_ROLES=5,TTL=600000;
const MAX_GROUPS=8,MAX_CHANNELS=40,MAX_ROLES=12;
const safeName=(s:string)=>s.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,80);
export function sourceStructure(channels:readonly {id:string;parentId:string|null;name:string;type:number;public:boolean;position:number}[]):Structure{
 const ordered=[...channels].sort((a,b)=>a.position-b.position||a.id.localeCompare(b.id));
 const categories=ordered.filter(c=>c.public&&c.type===ChannelType.GuildCategory);
 const result:Structure={groups:[],roles:[]};let total=0;
 const add=(name:string,children:typeof ordered)=>{
  if(!name||result.groups.some(x=>x.name===name)||result.groups.length>=LIMIT_GROUPS||total>=LIMIT_CHANNELS)return;
  const seen=new Set<string>(),group:{name:string;channels:{name:string;kind:Kind}[]}={name,channels:[]};
  for(const c of children){const n=safeName(c.name),kind=c.type===ChannelType.GuildVoice?'voice':'text';const k=kind+':'+n;
   if(!n||seen.has(k)||total>=LIMIT_CHANNELS||group.channels.length>=10)continue;
   seen.add(k);group.channels.push({name:n,kind});total++;
  }
  if(group.channels.length&&!result.groups.some(x=>x.name===name))result.groups.push(group);
 };
 const eligible=ordered.filter(c=>c.public&&(c.type===ChannelType.GuildText||c.type===ChannelType.GuildVoice));
 for(const cat of categories)add(safeName(cat.name),eligible.filter(c=>c.parentId===cat.id));
 add('📁 GERAL',eligible.filter(c=>c.parentId===null));
 return result;
}
export function describe(s:Structure){
 const lines=s.groups.map(gr=>'**'+escapeMarkdown(gr.name)+'**\n'+gr.channels.map(c=>(c.kind==='voice'?'🔊 ':'# ')+escapeMarkdown(c.name)).join('\n'));
 if(s.roles.length)lines.push('**Cargos decorativos**\n'+s.roles.map(r=>escapeMarkdown(r.name)).join(' · '));
 return lines.join('\n\n')||'Nenhum canal público compatível.';
}
type Session={id:string;actor:string;origin:string;channel:string;mode:Mode;step:'model'|'custom'|'customize'|'source'|'destination'|'confirm'|'ai';source?:string;dest?:string;structure?:Structure;expires:number};
const sessions=new Map<string,Session>(),busy=new Set<string>(),recent=new Map<string,number>();
export function assertSession(s:Session|undefined,actor:string,origin:string,channel:string,now=Date.now()):asserts s is Session{
 if(!s||s.expires<=now||s.actor!==actor||s.origin!==origin||s.channel!==channel)throw new RuleError('Sessão expirada ou não pertence a você. Abra o painel novamente.');
}
function startSession(actor:string,origin:string,channel:string,mode:Mode):Session{
 for(const [id,s] of sessions)if(s.expires<=Date.now()||s.actor===actor)sessions.delete(id);
 if(sessions.size>=300)throw new RuleError('Central ocupada. Tente novamente em instantes.');
 const s:Session={id:randomBytes(12).toString('hex'),actor,origin,channel,mode,step:'model',expires:Date.now()+TTL};sessions.set(s.id,s);return s;
}
const select=(s:Session,placeholder:string,options:{label:string;value:string;description?:string;emoji?:string}[])=>new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId('nyvox:server:select:'+s.id).setPlaceholder(placeholder).addOptions(options));
export type CustomKind='text'|'voice'|'roles'|'category';
export function customStructure(kind:CustomKind,category:string,raw:string):Structure{
 const clean=(v:string)=>{const n=v.trim();if(!n||n.length>80||/[\u0000-\u001f\u007f]/.test(n))throw new RuleError('Use nomes de 1 a 80 caracteres, sem caracteres de controle.');return n;};
 if(kind==='category')return {groups:[g(clean(category),[])],roles:[]};
 const lines=raw.split('\n').map(x=>x.trim()).filter(Boolean);
 if(!lines.length||lines.length>(kind==='roles'?MAX_ROLES:20))throw new RuleError('Informe de 1 a '+(kind==='roles'?MAX_ROLES:20)+' itens, um por linha.');
 if(kind==='roles'){
  const roles=lines.map(line=>{const [name,hex,...extra]=line.split('|').map(x=>x.trim());if(extra.length||hex&&!/^#?[0-9a-f]{6}$/i.test(hex))throw new RuleError('Use Nome ou Nome | #8b5cf6.');return r(clean(name),hex?parseInt(hex.replace('#',''),16):0x8b5cf6);});
  if(new Set(roles.map(x=>x.name.toLowerCase())).size!==roles.length)throw new RuleError('Não repita nomes de cargos.');
  return {groups:[],roles};
 }
 const names=lines.map(line=>{const n=clean(line);return kind==='text'?n.toLowerCase().replace(/\s+/g,'-'):n;});
 if(new Set(names.map(n=>n.toLowerCase())).size!==names.length)throw new RuleError('Não repita nomes de canais.');
 return {groups:[g(clean(category),kind==='text'?names:[],kind==='voice'?names:[])],roles:[]};
}
export function structureCounts(s:Structure){return {categories:s.groups.length,text:s.groups.reduce((n,g)=>n+g.channels.filter(c=>c.kind==='text').length,0),voice:s.groups.reduce((n,g)=>n+g.channels.filter(c=>c.kind==='voice').length,0),roles:s.roles.length};}
export function validateStructure(s:Structure){
 const c=structureCounts(s);
 if(c.categories>MAX_GROUPS||c.text+c.voice>MAX_CHANNELS||c.roles>MAX_ROLES||!c.categories&&!c.roles)throw new RuleError('Estrutura vazia ou acima dos limites de criação.');
 if(new Set(s.groups.map(g=>g.name.toLowerCase())).size!==s.groups.length||new Set(s.roles.map(r=>r.name.toLowerCase())).size!==s.roles.length)throw new RuleError('Nomes duplicados na estrutura.');
 for(const g of s.groups){if(!g.name||g.name.length>80||g.channels.length>50||new Set(g.channels.map(c=>c.kind+':'+c.name.toLowerCase())).size!==g.channels.length)throw new RuleError('Categoria inválida ou canais repetidos.');}
 return c;
}
export function filterStructure(s:Structure,selected:readonly string[]):Structure{
 if(!selected.length||selected.some(v=>!['text','voice','roles','category'].includes(v)))throw new RuleError('Selecione os itens que deseja criar.');
 const groups=s.groups.map(g=>({name:g.name,channels:g.channels.filter(c=>selected.includes(c.kind))})).filter(g=>selected.includes('category')||g.channels.length>0);
 const out={groups,roles:selected.includes('roles')?s.roles:[]};validateStructure(out);return out;
}
function serverView(p:{embeds:EmbedBuilder[];components:NonNullable<MessageCreateOptions['components']>}){return containerPayload(p.embeds,p.components);}
function customization(s:Session){
 const c=structureCounts(s.structure!);
 const options=[{label:'Categorias',value:'category',emoji:'📁',description:c.categories+' categorias',default:true},{label:'Canais de texto',value:'text',emoji:'💬',description:c.text+' canais',default:true},{label:'Canais de voz',value:'voice',emoji:'🔊',description:c.voice+' salas',default:true},{label:'Cargos',value:'roles',emoji:'🎨',description:c.roles+' cargos',default:true}];
 return serverView({embeds:[embed('🎨 Personalize o modelo','Selecione os tipos de itens que deseja criar. Categorias necessárias para os canais são incluídas automaticamente.')],components:[new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId('nyvox:server:parts:'+s.id).setPlaceholder('Tipos de itens').setMinValues(1).setMaxValues(4).addOptions(options)),cancel(s)]});
}
function customMenu(s:Session){
 return serverView({embeds:[embed('🎨 Criação personalizada','Crie categorias, canais de texto, salas de voz ou cargos com seus próprios nomes.')],components:[select(s,'O que deseja criar?',[{label:'Categoria vazia',value:'category',emoji:'📁'},{label:'Canais de texto',value:'text',emoji:'💬'},{label:'Canais de voz',value:'voice',emoji:'🔊'},{label:'Cargos coloridos',value:'roles',emoji:'🎨'}]),cancel(s)]});
}
function customModal(s:Session,kind:CustomKind){
 const m=new ModalBuilder().setCustomId('nyvox:server:custom-'+kind+':'+s.id).setTitle('Personalizar estrutura');
 if(kind!=='roles')m.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('category').setLabel('Nome da categoria').setStyle(TextInputStyle.Short).setMaxLength(80).setRequired(true)));
 if(kind!=='category')m.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('items').setLabel(kind==='roles'?'Cargos (um por linha, até 12)':'Canais (um por linha, até 20)').setPlaceholder(kind==='roles'?'VIP | #ffd700\nMembro | #8b5cf6':kind==='voice'?'Geral\nMúsica\nJogos':'chat-geral\nanúncios\nsugestões').setStyle(TextInputStyle.Paragraph).setMaxLength(1800).setRequired(true)));
 return m;
}
function cancel(s:Session){return new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:server:cancel:'+s.id).setLabel('Cancelar').setStyle(ButtonStyle.Secondary));}
function chooseGuild(client:Client,s:Session,source:boolean){
 const guilds=client.guilds.cache.filter(x=>x.available&&x.ownerId===s.actor&&(!source?x.id!==s.source:true)).sort((a,b)=>a.name.localeCompare(b.name)).first(25);
 if(!guilds.length)throw new RuleError(source?'Não encontrei um servidor de referência que você possua e que tenha o Nyvox.':'Não encontrei outro servidor seu com o Nyvox instalado. Adicione o bot ao destino antes de continuar.');
 return serverView({embeds:[embed(source?'✨ Escolha a referência':'📍 Escolha o destino','Selecione um servidor do qual você é proprietário. '+(source?'Somente canais públicos serão considerados (até 5 categorias, 20 canais e 10 por categoria).':'Nenhuma alteração será feita até confirmar.')).setColor(source?0x38bdf8:0x8b5cf6)],components:[select(s,source?'Servidor de referência':'Servidor de destino',guilds.map(x=>({label:safeName(x.name)||'Servidor',value:x.id,description:source?'Referência autorizada':'Seu servidor'}))),cancel(s)]});
}
async function owned(client:Client,id:string,actor:string){
 if(!/^\d{17,20}$/.test(id)||!client.guilds.cache.has(id))throw new RuleError('Servidor não encontrado. Adicione o Nyvox antes de continuar.');
 const guild=await client.guilds.fetch({guild:id,force:true});
 if(guild.ownerId!==actor)throw new RuleError('Somente o proprietário do servidor pode usar esta operação.');
 return guild;
}
function confirmation(s:Session,dest:Guild){
 const st=s.structure!;
 const c=validateStructure(st);
 const preview=describe(st);
 if(preview.length>3800)throw new RuleError('A estrutura excede o tamanho da prévia. Escolha uma referência mais compacta.');
 const row=new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:server:apply:'+s.id).setLabel('Confirmar criação').setStyle(ButtonStyle.Success).setEmoji('✅'),new ButtonBuilder().setCustomId('nyvox:server:cancel:'+s.id).setLabel('Cancelar').setStyle(ButtonStyle.Secondary));
 return serverView({embeds:[embed('📋 Prévia da estrutura','**Destino:** '+escapeMarkdown(dest.name)+'\n'+c.categories+' categorias · '+c.text+' texto · '+c.voice+' voz · '+c.roles+' cargos\n\n'+preview).addFields({name:'Atenção',value:'Somente itens novos serão criados. Cargos novos são decorativos, sem privilégios. Canais seguem as permissões do destino; nomes de referência podem ser reduzidos a 80 caracteres. Categorias com permissões personalizadas não serão reutilizadas.'}).setColor(0x8b5cf6)],components:[row]});
}
async function applyStructure(guild:Guild,s:Structure,actor:string){
 if(busy.has(guild.id)||busy.size>=3||(recent.get(guild.id)??0)>Date.now())throw new RuleError('Há outra operação em andamento ou recente. Aguarde um minuto.');
 busy.add(guild.id);for(const [id,t] of recent)if(t<=Date.now())recent.delete(id);recent.set(guild.id,Date.now()+60000);
 let created=0,skipped=0;
 try{
  if(guild.ownerId!==actor)throw new RuleError('Proprietário do servidor mudou.');
  const bot=await guild.members.fetchMe({force:true});
  validateStructure(s);
  if(s.groups.length&&!bot.permissions.has(PermissionFlagsBits.ManageChannels))throw new RuleError('Conceda ao Nyvox Gerenciar canais no servidor de destino.');
  if(s.roles.length&&!bot.permissions.has(PermissionFlagsBits.ManageRoles))throw new RuleError('Conceda ao Nyvox Gerenciar cargos para criar os cargos decorativos.');
  const channels=await guild.channels.fetch(),roles=await guild.roles.fetch();
  if(channels.size+s.groups.length+s.groups.reduce((n,g)=>n+g.channels.length,0)>500||roles.size+s.roles.length>250)throw new RuleError('O servidor está próximo do limite de canais ou cargos.');
  const reason='Nyvox Server Tools — confirmação do proprietário '+actor;
  for(const gr of s.groups){
   const matches=channels.filter(c=>c?.type===ChannelType.GuildCategory&&c.name===gr.name);
   if(matches.size>1){skipped+=1+gr.channels.length;continue;}
   let category=matches.first();
   if(category&&category.type===ChannelType.GuildCategory&&category.permissionOverwrites.cache.size){skipped+=1+gr.channels.length;continue;}
   if(!category){category=await guild.channels.create({name:gr.name,type:ChannelType.GuildCategory,reason});created++;}
   else skipped++;
   for(const ch of gr.channels){
    const type=ch.kind==='voice'?ChannelType.GuildVoice:ChannelType.GuildText;
    if(channels.some(c=>c?.parentId===category!.id&&c.name===ch.name&&c.type===type)){skipped++;continue;}
    await guild.channels.create({name:ch.name,type,parent:category.id,reason});created++;
   }
  }
  for(const role of s.roles){
   if(roles.some(x=>x.name===role.name)){skipped++;continue;}
   await guild.roles.create({name:role.name,color:role.color,permissions:[],mentionable:false,hoist:false,reason});created++;
  }
  return {created,skipped,partial:false};
 }catch(e){if(!created)throw e;return {created,skipped,partial:true};}
 finally{busy.delete(guild.id);}
}
export function parseGeneratedStructure(raw:unknown):Structure{
 if(!raw||typeof raw!=='object')throw new RuleError('Estrutura inválida.');
 const x=raw as Record<string,unknown>;
 if(!Array.isArray(x.groups)||!Array.isArray(x.roles)||x.groups.length>MAX_GROUPS||x.roles.length>MAX_ROLES)throw new RuleError('Estrutura inválida.');
 const name=(n:unknown)=>{if(typeof n!=='string'||!n.trim()||n.length>80||/[\u0000-\u001f\u007f]/.test(n))throw new RuleError('Nome inválido.');return n.trim();};
 const groups=x.groups.map(gr=>{if(!gr||!Array.isArray(gr.channels)||gr.channels.length>MAX_CHANNELS)throw new RuleError('Categoria inválida.');return {name:name(gr.name),channels:gr.channels.map((c:unknown)=>{if(!c||typeof c!=='object')throw new RuleError('Canal inválido.');const v=c as Record<string,unknown>;if(v.kind!=='text'&&v.kind!=='voice')throw new RuleError('Tipo inválido.');const kind=v.kind as Kind;const n=name(v.name);return {kind,name:kind==='text'?n.toLowerCase().replace(/\s+/g,'-'):n};})};});
 const roles=x.roles.map(v=>{if(!v||!Number.isInteger(v.color)||v.color<0||v.color>0xffffff)throw new RuleError('Cargo inválido.');return {name:name(v.name),color:v.color as number};});
 const st:Structure={groups,roles};validateStructure(st);if(describe(st).length>3800)throw new RuleError('Estrutura muito longa.');return st;
}
export async function serverInteraction(i:ButtonInteraction|StringSelectMenuInteraction|ModalSubmitInteraction){
 if(!i.customId.startsWith('nyvox:server:'))return false;
 try{
  if(!i.guildId||!i.channelId)throw new RuleError('Use o painel dentro de um servidor.');
  const [ns,area,action,value,...rest]=i.customId.split(':');
  if(ns!=='nyvox'||area!=='server'||rest.length)throw new RuleError('Painel inválido.');
  if(i.isButton()&&action==='open'&&value==='ai'){
   if(!i.client.guilds.cache.some(g=>g.available&&g.ownerId===i.user.id))throw new RuleError('Você precisa ter um servidor com o Nyvox instalado.');
   const s=startSession(i.user.id,i.guildId,i.channelId,'build');s.step='ai';
   await i.showModal(new ModalBuilder().setCustomId('nyvox:server:generate:'+s.id).setTitle('Criar com IA').addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('idea').setLabel('Estrutura (Groq; sem dados pessoais)').setPlaceholder('Ex.: comunidade de jogos, estilo minimalista').setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true))));return true;
  }
  if(i.isButton()&&action==='open'&&(value==='build'||value==='custom')){
   await i.deferReply({flags:MessageFlags.Ephemeral});
   const s=startSession(i.user.id,i.guildId,i.channelId,'build');
   if(value==='custom'){s.step='custom';await i.editReply(v2Edit(customMenu(s)));return true;}
   await i.editReply(v2Edit(serverView({embeds:[embed('🏗️ Escolha um modelo','Selecione o estilo que combina com seu servidor.').setColor(0x8b5cf6)],components:[select(s,'Escolha um modelo',Object.entries(MODELS).map(([value,m])=>({value,label:m.name,description:m.description,emoji:m.emoji}))),cancel(s)]})));

   return true;
  }
  if(action==='open'&&value==='inspire')throw new RuleError('O Inspira Server foi descontinuado. Use /criarservidor.');
  const s=sessions.get(value);assertSession(s,i.user.id,i.guildId,i.channelId);
  if(i.isModalSubmit()&&action==='generate'&&s.step==='ai'){
   s.step='model';await i.deferReply({flags:MessageFlags.Ephemeral});
   try{
    const result=await projectJSON(i.user.id,'Gere somente JSON de estrutura Discord com groups:[{name,channels:[{name,kind:"text" ou "voice"}]}],roles:[{name,color:número inteiro RGB}]. Até 5 categorias, 20 canais totais, 8 cargos decorativos, nomes até 50 caracteres. Respeite o tema e estilo pedido. Não inclua permissões, IDs, links, comandos ou dados pessoais. Não execute ações.',i.fields.getTextInputValue('idea'));
    if(sessions.get(s.id)!==s||s.expires<=Date.now())throw new RuleError('Sessão expirada.');
    s.structure=parseGeneratedStructure(result);s.step='customize';await i.editReply(v2Edit(customization(s)));return true;
   }catch(e){sessions.delete(s.id);throw e;}
  }
  if(i.isButton()&&action==='cancel'){sessions.delete(s.id);await i.update(v2Edit(serverView({embeds:[embed('Operação cancelada','Nenhuma alteração realizada.')],components:[]})));return true;}
  if(i.isModalSubmit()&&action.startsWith('custom-')&&s.step==='custom'){
   const kind=action.slice(7) as CustomKind;
   if(!['text','voice','roles','category'].includes(kind))throw new RuleError('Tipo de criação inválido.');
   const category=kind==='roles'?'':i.fields.getTextInputValue('category');
   const raw=kind==='category'?'':i.fields.getTextInputValue('items');
   const st=customStructure(kind,category,raw);validateStructure(st);
   await i.deferUpdate();
   if(sessions.get(s.id)!==s||s.step!=='custom')throw new RuleError('Sessão alterada.');
   s.structure=st;s.step='destination';
   await i.editReply(v2Edit(chooseGuild(i.client,s,false)));return true;
  }
  if(i.isStringSelectMenu()&&action==='parts'&&s.step==='customize'){
   const st=filterStructure(s.structure!,i.values);
   await i.deferUpdate();if(sessions.get(s.id)!==s||s.step!=='customize')throw new RuleError('Sessão alterada.');
   s.structure=st;s.step='destination';await i.editReply(v2Edit(chooseGuild(i.client,s,false)));return true;
  }
  if(i.isStringSelectMenu()&&action==='select'){
   const selected=i.values[0];
   const step=s.step;
   if(step==='custom'){if(!['category','text','voice','roles'].includes(selected))throw new RuleError('Tipo inválido.');await i.showModal(customModal(s,selected as CustomKind));return true;}
   if(step==='confirm'||step==='customize'||step==='source')throw new RuleError('Use os controles da etapa atual.');
   await i.deferUpdate();
   if(sessions.get(s.id)!==s||s.step!==step)throw new RuleError('Esta etapa já foi concluída.');
   if(step==='model'){
    if(!Object.hasOwn(MODELS,selected))throw new RuleError('Modelo inválido.');
    s.structure=MODELS[selected as keyof typeof MODELS].structure;s.step='customize';
    await i.editReply(v2Edit(customization(s)));

   }else{
    if(selected===s.source)throw new RuleError('Escolha outro servidor de destino.');
    const dest=await owned(i.client,selected,s.actor);
    if(sessions.get(s.id)!==s||s.step!==step)throw new RuleError('Sessão alterada. Abra o painel novamente.');
    s.dest=dest.id;s.step='confirm';
    await i.editReply(v2Edit(confirmation(s,dest)));
   }
   return true;
  }
  if(i.isButton()&&action==='apply'&&s.step==='confirm'&&s.dest&&s.structure){
   sessions.delete(s.id);
   await i.deferUpdate();
   await i.editReply(v2Edit(serverView({embeds:[embed('⏳ Criando estrutura','Aguarde enquanto o Nyvox cria os itens aprovados.')],components:[]})));
   const dest=await owned(i.client,s.dest,s.actor);
   const result=await applyStructure(dest,s.structure,s.actor);
   await i.editReply(v2Edit(serverView({embeds:[embed(result.partial?'⚠️ Criação parcial':'✅ Estrutura concluída','**Servidor:** '+escapeMarkdown(dest.name)+'\n**Itens criados:** '+result.created+'\n**Itens ignorados:** '+result.skipped+'\n'+(result.partial?'Uma falha interrompeu a operação. Os itens já criados foram preservados; confira o servidor antes de tentar novamente.':'Nenhum item existente foi alterado ou removido.')).setColor(result.partial?0xf0b232:0x57f287)],components:[]})));
   return true;
  }
  throw new RuleError('Ação inválida ou já concluída.');
 }catch(e){
  const content=e instanceof RuleError?e.message:'Não foi possível concluir. Confira as permissões do Nyvox no servidor e tente novamente.';
  if(!(e instanceof RuleError))console.error('Server Tools:',e instanceof Error?e.name:'Erro');
  const payload=containerPayload([embed('⚠️ Não foi possível concluir',content)]);
  if(i.deferred||i.replied)await i.editReply(v2Edit(payload)).catch(()=>{});
  else await i.reply({...payload,flags:MessageFlags.Ephemeral|MessageFlags.IsComponentsV2}).catch(()=>{});
 }
 return true;
}
