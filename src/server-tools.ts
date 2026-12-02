import {ActionRowBuilder,ButtonBuilder,ButtonStyle,StringSelectMenuBuilder,ChannelType,PermissionFlagsBits,MessageFlags,escapeMarkdown,ModalBuilder,TextInputBuilder,TextInputStyle} from 'discord.js';
import type {Client,Guild,ButtonInteraction,StringSelectMenuInteraction,ModalSubmitInteraction,GuildMember} from 'discord.js';
import {randomBytes} from 'node:crypto';
import {RuleError} from './economy.ts';
import {embed} from './views.ts';
type Mode='build'|'inspire';
type Kind='text'|'voice';
export type Structure={groups:{name:string;channels:{name:string;kind:Kind}[]}[];roles:{name:string;color:number}[]};
const g=(name:string,text:string[],voice:string[]=[])=>({name,channels:[...text.map(name=>({name,kind:'text' as const})),...voice.map(name=>({name,kind:'voice' as const}))]});
const r=(name:string,color:number)=>({name,color});
export const MODELS={
 comunidade:{name:'Comunidade',emoji:'💬',description:'Conversa, eventos e novas amizades',structure:{groups:[g('📌 INFORMAÇÕES',['📜・regras','📢・anúncios','👋・boas-vindas']),g('💬 COMUNIDADE',['💬・chat','📷・mídia','🤖・comandos'],['🔊・Geral','🎵・Música']),g('🎉 EVENTOS',['🎁・sorteios','📅・eventos'])],roles:[r('💜 Membro',0x9b72f2),r('✨ VIP',0xf0b232)]}},
 mercado:{name:'Mercado e loja',emoji:'🛍️',description:'Catálogo, planos e avaliações',structure:{groups:[g('📌 INFORMAÇÕES',['📜・regras','📢・anúncios']),g('🛍️ MERCADO',['🛒・produtos','💎・planos','📋・pedidos','⭐・avaliações']),g('💬 COMUNIDADE',['💬・chat','🎁・sorteios','🤖・comandos'],['🔊・Geral'])],roles:[r('🛍️ Cliente',0x9b72f2),r('💎 VIP',0x52c7df)]}},
 gaming:{name:'Gaming',emoji:'🎮',description:'Times, partidas e clipes',structure:{groups:[g('📌 INFORMAÇÕES',['📜・regras','📢・anúncios']),g('🎮 GAMING',['💬・chat','🎯・procurar-time','📸・clipes','🏆・campeonatos'],['🎮・Squad 1','🎮・Squad 2']),g('☕ SOCIAL',['🤖・comandos'],['🔊・Geral'])],roles:[r('🎮 Gamer',0x57f287),r('🏆 Competidor',0xfee75c)]}},
 dev:{name:'Programação',emoji:'💻',description:'Projetos, estudos e colaboração',structure:{groups:[g('📌 INFORMAÇÕES',['📜・regras','📢・anúncios']),g('💻 DESENVOLVIMENTO',['💬・chat','🛠️・projetos','❓・dúvidas','📚・recursos'],['💻・Coworking']),g('☕ SOCIAL',['🤖・comandos'],['🔊・Geral'])],roles:[r('💻 Developer',0x5865f2),r('📚 Estudante',0x9b72f2)]}},
 rp:{name:'Roleplay',emoji:'🎭',description:'Personagens, histórias e cenas',structure:{groups:[g('📌 INFORMAÇÕES',['📜・regras','📢・anúncios']),g('🎭 ROLEPLAY',['📝・personagens','📖・história','🎬・cenas'],['🎭・Cena 1','🎭・Cena 2']),g('💬 SOCIAL',['💬・chat','🤖・comandos'],['🔊・Geral'])],roles:[r('🎭 Personagem',0x9b72f2),r('📖 Narrador',0xfee75c)]}}
} satisfies Record<string,{name:string;emoji:string;description:string;structure:Structure}>;
export function serverPanel(mode:Mode){
 const build=mode==='build';
 const title=build?'🏗️ ┃ Criar Servidor':'🎨 ┃ Inspirar Servidor';
 const section=(label:string,body:string)=>'\`\`\`\n[+] '+label+':\n\`\`\`\n'+body;
 const desc=build?[
 section('O que faz','> Monta a estrutura de um servidor seu: categorias, canais de texto e voz e cargos decorativos.'),
 section('Modelos','💬 Comunidade · 🛍️ Mercado · 🎮 Gaming · 💻 Programação · 🎭 RP'),
 section('Como funciona','**1.** Crie um servidor no Discord e adicione o Nyvox.\n**2.** Clique em **Criar Servidor** e escolha um modelo.\n**3.** Selecione seu servidor de destino.\n**4.** Confira a prévia e confirme.'),
 section('Servidor de destino','> Deve ser seu e ter o Nyvox com Gerenciar canais e cargos. Os canais existentes são preservados.')
 ]:[
 section('O que faz','> Usa como inspiração categorias, canais públicos e cargos decorativos de um servidor que você participa.'),
 section('Como funciona','**1.** Crie um servidor no Discord e adicione o Nyvox.\n**2.** Clique em **Inspirar Servidor**.\n**3.** Escolha a referência e seu servidor de destino.\n**4.** Confira a prévia e confirme.'),
 section('Servidor de referência','> Não precisa ser seu. O Nyvox precisa estar nele e você deve ser membro. Se não aparecer na lista, informe o ID do servidor.'),
 section('O que não é copiado','> Mensagens, membros, canais privados, cargos de bots, arquivos ou permissões. Nenhum canal existente é apagado.')
 ];
 return {embed:embed(title,desc.join('\n\n')).setColor(build?0x8b5cf6:0x38bdf8).setFooter({text:'Nyvox • Server Tools'}),row:new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:server:open:'+mode).setLabel(build?'Criar Servidor':'Inspirar Servidor').setEmoji(build?'🏗️':'🎨').setStyle(ButtonStyle.Secondary),new ButtonBuilder().setLabel('Adicionar Nyvox').setStyle(ButtonStyle.Link).setURL('https://discord.com/oauth2/authorize?client_id=1577423127619829912&scope=bot%20applications.commands&permissions=268487696'))};
}
const LIMIT_GROUPS=5,LIMIT_CHANNELS=20,LIMIT_ROLES=5,TTL=600000;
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
type Session={id:string;actor:string;origin:string;channel:string;mode:Mode;step:'model'|'source'|'destination'|'confirm';source?:string;dest?:string;structure?:Structure;expires:number};
const sessions=new Map<string,Session>(),busy=new Set<string>(),recent=new Map<string,number>();
export function assertSession(s:Session|undefined,actor:string,origin:string,channel:string,now=Date.now()):asserts s is Session{
 if(!s||s.expires<=now||s.actor!==actor||s.origin!==origin||s.channel!==channel)throw new RuleError('Sessão expirada ou não pertence a você. Abra o painel novamente.');
}
function startSession(actor:string,origin:string,channel:string,mode:Mode):Session{
 for(const [id,s] of sessions)if(s.expires<=Date.now()||s.actor===actor)sessions.delete(id);
 if(sessions.size>=300)throw new RuleError('Central ocupada. Tente novamente em instantes.');
 const s:Session={id:randomBytes(12).toString('hex'),actor,origin,channel,mode,step:mode==='build'?'model':'source',expires:Date.now()+TTL};sessions.set(s.id,s);return s;
}
const select=(s:Session,placeholder:string,options:{label:string;value:string;description?:string;emoji?:string}[])=>new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId('nyvox:server:select:'+s.id).setPlaceholder(placeholder).addOptions(options));
function cancel(s:Session){return new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:server:cancel:'+s.id).setLabel('Cancelar').setStyle(ButtonStyle.Secondary));}
function chooseGuild(client:Client,s:Session,source:boolean){
 const guilds=client.guilds.cache.filter(x=>x.available&&x.ownerId===s.actor&&(!source?x.id!==s.source:true)).sort((a,b)=>a.name.localeCompare(b.name)).first(25);
 if(!guilds.length)throw new RuleError(source?'Não encontrei um servidor de referência que você possua e que tenha o Nyvox.':'Não encontrei outro servidor seu com o Nyvox instalado. Adicione o bot ao destino antes de continuar.');
 return {embeds:[embed(source?'✨ Escolha a referência':'📍 Escolha o destino','Selecione um servidor do qual você é proprietário. '+(source?'Somente canais públicos serão considerados (até 5 categorias, 20 canais e 10 por categoria).':'Nenhuma alteração será feita até confirmar.')).setColor(source?0x38bdf8:0x8b5cf6)],components:[select(s,source?'Servidor de referência':'Servidor de destino',guilds.map(x=>({label:safeName(x.name)||'Servidor',value:x.id,description:source?'Referência autorizada':'Seu servidor'}))),cancel(s)]};
}
export function publicRoleStructure(roles:readonly {name:string;color:number;managed:boolean;hoist:boolean;everyone:boolean;admin:boolean;position:number}[]){
 const seen=new Set<string>(),out:Structure['roles']=[];
 for(const role of [...roles].sort((a,b)=>a.position-b.position)){
  const name=safeName(role.name);
  if(!name||role.managed||role.everyone||role.admin||!role.hoist||seen.has(name))continue;
  seen.add(name);out.push({name,color:role.color});
  if(out.length>=LIMIT_ROLES)break;
 }
 return out;
}
async function sourceGuild(client:Client,id:string,actor:string){
 if(!/^\d{17,20}$/.test(id)||!client.guilds.cache.has(id))throw new RuleError('Referência indisponível. O Nyvox precisa estar no servidor e você deve participar dele.');
 const guild=await client.guilds.fetch({guild:id,force:true});
 const member=await guild.members.fetch({user:actor,force:true}).catch(()=>null);
 if(!member)throw new RuleError('Referência indisponível. O Nyvox precisa estar no servidor e você deve participar dele.');
 return {guild,member};
}
async function chooseSource(client:Client,s:Session){
 const candidates=client.guilds.cache.filter(x=>x.available&&(x.ownerId===s.actor||x.members.cache.has(s.actor)||x.id===s.origin)).sort((a,b)=>a.name.localeCompare(b.name)).first(25);
 const matches:Guild[]=[];
 for(let n=0;n<candidates.length;n+=4){
  const batch=await Promise.all(candidates.slice(n,n+4).map(async g=>{try{return (await sourceGuild(client,g.id,s.actor)).guild;}catch{return null;}}));
  matches.push(...batch.filter(g=>g!==null));
 }
 const options=matches.map(g=>({label:safeName(g.name)||'Servidor',value:g.id,description:'Servidor em comum'}));
 const controls=new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:server:sourceid:'+s.id).setLabel('Informar ID do servidor').setStyle(ButtonStyle.Secondary),new ButtonBuilder().setCustomId('nyvox:server:cancel:'+s.id).setLabel('Cancelar').setStyle(ButtonStyle.Secondary));
 return {embeds:[embed('🎨 Escolha a referência','Escolha um servidor em comum ou informe o ID de outro servidor que você participa e que tenha o Nyvox. Não precisa ser o dono. Somente canais públicos e cargos decorativos serão considerados (até 5 categorias, 20 canais e 5 cargos).').setColor(0x38bdf8)],components:options.length?[select(s,'Servidor de referência',options),controls]:[controls]};
}
async function useSource(client:Client,s:Session,id:string){
 const {guild,member}=await sourceGuild(client,id,s.actor);
 const st=await readSource(guild,member);
 if(!st.groups.length)throw new RuleError('Nenhum canal público de texto ou voz disponível na referência.');
 if(sessions.get(s.id)!==s||s.step!=='source'||s.expires<=Date.now())throw new RuleError('Sessão alterada. Abra o painel novamente.');
 s.source=guild.id;s.structure=st;s.step='destination';
 return chooseGuild(client,s,false);
}
async function owned(client:Client,id:string,actor:string){
 if(!/^\d{17,20}$/.test(id)||!client.guilds.cache.has(id))throw new RuleError('Servidor não encontrado. Adicione o Nyvox antes de continuar.');
 const guild=await client.guilds.fetch({guild:id,force:true});
 if(guild.ownerId!==actor)throw new RuleError('Somente o proprietário do servidor pode usar esta operação.');
 return guild;
}
async function readSource(guild:Guild,member:GuildMember){
 const channels=await guild.channels.fetch();
 const me=await guild.members.fetchMe({force:true});
 const st=sourceStructure([...channels.values()].filter(c=>c!==null).map(c=>({id:c.id,parentId:c.parentId,name:c.name,type:c.type,position:'rawPosition' in c?c.rawPosition:0,public:('permissionsFor' in c)&&Boolean(c.permissionsFor(guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel))&&Boolean(c.permissionsFor(me)?.has(PermissionFlagsBits.ViewChannel))&&Boolean(c.permissionsFor(member)?.has(PermissionFlagsBits.ViewChannel))})));
 const roles=await guild.roles.fetch();
 st.roles=publicRoleStructure([...roles.values()].map(r=>({name:r.name,color:r.color,managed:r.managed,hoist:r.hoist,everyone:r.id===guild.id,admin:r.permissions.has(PermissionFlagsBits.Administrator),position:r.position})));
 return st;
}
function confirmation(s:Session,dest:Guild){
 const st=s.structure!;
 const preview=describe(st);
 if(preview.length>3500)throw new RuleError('A estrutura excede o tamanho da prévia. Escolha uma referência mais compacta.');
 const row=new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:server:apply:'+s.id).setLabel('Confirmar criação').setStyle(ButtonStyle.Success).setEmoji('✅'),new ButtonBuilder().setCustomId('nyvox:server:cancel:'+s.id).setLabel('Cancelar').setStyle(ButtonStyle.Secondary));
 return {embeds:[embed('📋 Prévia da estrutura','**Destino:** '+escapeMarkdown(dest.name)+'\n\n'+preview).addFields({name:'Atenção',value:'Somente itens novos serão criados. Cargos novos são decorativos, sem privilégios. Canais seguem as permissões do destino; nomes de referência podem ser reduzidos a 80 caracteres. Categorias com permissões personalizadas não serão reutilizadas.'}).setColor(0x8b5cf6)],components:[row]};
}
async function applyStructure(guild:Guild,s:Structure,actor:string){
 if(busy.has(guild.id)||busy.size>=3||(recent.get(guild.id)??0)>Date.now())throw new RuleError('Há outra operação em andamento ou recente. Aguarde um minuto.');
 busy.add(guild.id);for(const [id,t] of recent)if(t<=Date.now())recent.delete(id);recent.set(guild.id,Date.now()+60000);
 let created=0,skipped=0;
 try{
  if(guild.ownerId!==actor)throw new RuleError('Proprietário do servidor mudou.');
  const bot=await guild.members.fetchMe({force:true});
  if(!bot.permissions.has(PermissionFlagsBits.ManageChannels))throw new RuleError('Conceda ao Nyvox Gerenciar canais no servidor de destino.');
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
export async function serverInteraction(i:ButtonInteraction|StringSelectMenuInteraction|ModalSubmitInteraction){
 if(!i.customId.startsWith('nyvox:server:'))return false;
 try{
  if(!i.guildId||!i.channelId)throw new RuleError('Use o painel dentro de um servidor.');
  const [ns,area,action,value,...rest]=i.customId.split(':');
  if(ns!=='nyvox'||area!=='server'||rest.length)throw new RuleError('Painel inválido.');
  if(i.isButton()&&action==='open'&&(value==='build'||value==='inspire')){
   await i.deferReply({flags:MessageFlags.Ephemeral});
   const s=startSession(i.user.id,i.guildId,i.channelId,value);
   if(value==='build')await i.editReply({embeds:[embed('🏗️ Escolha um modelo','Selecione o estilo que combina com seu servidor.').setColor(0x8b5cf6)],components:[select(s,'Escolha um modelo',Object.entries(MODELS).map(([value,m])=>({value,label:m.name,description:m.description,emoji:m.emoji}))),cancel(s)]});
   else await i.editReply(await chooseSource(i.client,s));
   return true;
  }
  const s=sessions.get(value);assertSession(s,i.user.id,i.guildId,i.channelId);
  if(i.isButton()&&action==='sourceid'&&s.step==='source'){
   const modal=new ModalBuilder().setCustomId('nyvox:server:sourceform:'+s.id).setTitle('Servidor de referência').addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('guild').setLabel('ID do servidor').setStyle(TextInputStyle.Short).setMinLength(17).setMaxLength(20).setRequired(true)));
   await i.showModal(modal);return true;
  }
  if(i.isModalSubmit()&&action==='sourceform'&&s.step==='source'){
   await i.deferReply({flags:MessageFlags.Ephemeral});
   await i.editReply(await useSource(i.client,s,i.fields.getTextInputValue('guild').trim()));return true;
  }
  if(i.isButton()&&action==='cancel'){sessions.delete(s.id);await i.update({embeds:[embed('Operação cancelada','Nenhuma alteração realizada.')],components:[]});return true;}
  if(i.isStringSelectMenu()&&action==='select'){
   const selected=i.values[0];
   const step=s.step;
   if(step==='confirm')throw new RuleError('Use o botão de confirmação.');
   await i.deferUpdate();
   if(sessions.get(s.id)!==s||s.step!==step)throw new RuleError('Esta etapa já foi concluída.');
   if(step==='model'){
    if(!Object.hasOwn(MODELS,selected))throw new RuleError('Modelo inválido.');
    s.structure=MODELS[selected as keyof typeof MODELS].structure;s.step='destination';
    await i.editReply(await chooseGuild(i.client,s,false));
   }else if(step==='source'){
    await i.editReply(await useSource(i.client,s,selected));
   }else{
    if(selected===s.source)throw new RuleError('Escolha outro servidor de destino.');
    const dest=await owned(i.client,selected,s.actor);
    if(sessions.get(s.id)!==s||s.step!==step)throw new RuleError('Sessão alterada. Abra o painel novamente.');
    s.dest=dest.id;s.step='confirm';
    await i.editReply(confirmation(s,dest));
   }
   return true;
  }
  if(i.isButton()&&action==='apply'&&s.step==='confirm'&&s.dest&&s.structure){
   sessions.delete(s.id);
   await i.deferUpdate();
   await i.editReply({embeds:[embed('⏳ Criando estrutura','Aguarde enquanto o Nyvox cria os itens aprovados.')],components:[]});
   const dest=await owned(i.client,s.dest,s.actor);
   if(s.source){
    const {guild:source,member}=await sourceGuild(i.client,s.source,s.actor);
    if(JSON.stringify(await readSource(source,member))!==JSON.stringify(s.structure))throw new RuleError('A referência mudou. Gere uma nova prévia antes de aplicar.');
   }
   const result=await applyStructure(dest,s.structure,s.actor);
   await i.editReply({embeds:[embed(result.partial?'⚠️ Criação parcial':'✅ Estrutura concluída','**Servidor:** '+escapeMarkdown(dest.name)+'\n**Itens criados:** '+result.created+'\n**Itens ignorados:** '+result.skipped+'\n'+(result.partial?'Uma falha interrompeu a operação. Os itens já criados foram preservados; confira o servidor antes de tentar novamente.':'Nenhum item existente foi alterado ou removido.')).setColor(result.partial?0xf0b232:0x57f287)],components:[]});
   return true;
  }
  throw new RuleError('Ação inválida ou já concluída.');
 }catch(e){
  const content=e instanceof RuleError?e.message:'Não foi possível concluir. Confira as permissões do Nyvox no servidor e tente novamente.';
  if(!(e instanceof RuleError))console.error('Server Tools:',e instanceof Error?e.name:'Erro');
  const payload={embeds:[embed('⚠️ Não foi possível concluir',content)],components:[],allowedMentions:{parse:[] as []}};
  if(i.deferred||i.replied)await i.editReply(payload).catch(()=>{});
  else await i.reply({...payload,flags:MessageFlags.Ephemeral}).catch(()=>{});
 }
 return true;
}
