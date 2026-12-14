import {ActionRowBuilder,ButtonBuilder,ButtonStyle,StringSelectMenuBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,MessageFlags,PermissionFlagsBits as P,ChannelType,MediaGalleryBuilder,MediaGalleryItemBuilder,ContainerBuilder,FileBuilder,escapeMarkdown} from 'discord.js';
import type {Interaction,Message,ButtonInteraction,StringSelectMenuInteraction,ModalSubmitInteraction} from 'discord.js';
import {randomBytes} from 'node:crypto';
import {panelHeader,panelText,panelSeparator,staffPanelNotice} from './panel-style.ts';
import {serverPanelPayload} from './server-tools.ts';
import {automationPanel} from './automation.ts';
import {microbitPanel} from './microbit.ts';
import {authorizePanelPublication} from './owners.ts';
import type {ToolPanelStore} from './panel-registry.ts';
import {removeInvocation} from './command-cleanup.ts';
import {RuleError} from './economy.ts';
import {StudioStore,kinds,template,validateDraft} from './studio-store.ts';
import type {Project,Draft,Block,BlockKind} from './studio-store.ts';
const flags=MessageFlags.IsComponentsV2 as const;
const privateFlags=MessageFlags.IsComponentsV2|MessageFlags.Ephemeral;
const noMentions={parse:[] as []};
const ns='nyvox:studio:';
const neutral=(s:string)=>escapeMarkdown(s).replace(/@/g,'@\u200b');
const labels:Record<BlockKind,string>={titulo:'Título',texto:'Texto',divisoria:'Divisória',imagem:'Imagem / GIF',link:'Botão de link',resposta:'Resposta privada',formulario:'Formulário'};
const button=(id:string,label:string,style=ButtonStyle.Secondary)=>new ButtonBuilder().setCustomId(ns+id).setLabel(label).setStyle(style);
const row=(...buttons:ButtonBuilder[])=>new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons);
const menu=(id:string,placeholder:string,options:{label:string;value:string;description?:string}[])=>new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(ns+id).setPlaceholder(placeholder).addOptions(options));
const payload=(c:ContainerBuilder)=>({components:[c],flags,allowedMentions:noMentions});
const base=(title:string,desc:string)=>new ContainerBuilder().addTextDisplayComponents(panelText('## '+neutral(title)+'\n'+desc)).addSeparatorComponents(panelSeparator());
const notice=(title:string,body:string)=>({...staffPanelNotice(title,body),flags:privateFlags});
const modes=[{label:'Panel Builder',value:'panel',description:'Monte painéis em Components V2'},{label:'Form Builder',value:'form',description:'Crie formulários personalizados'},{label:'Command Builder',value:'command',description:'Configure respostas de comandos'},{label:'Action Builder',value:'action',description:'Configure botões e respostas'}];
export function toolsPanel(allowBanner=true){
 const {container,files}=panelHeader('geral','CENTRAL DE FERRAMENTAS | NYVOX',undefined,allowBanner);
 container.addTextDisplayComponents(panelText('Crie, personalize e desenvolva seus projetos.')).addSeparatorComponents(panelSeparator())
 .addTextDisplayComponents(panelText('### Ferramentas\n**Server Builder** — estruturas de servidores.\n**Automation Builder** — projetos e automações.\n**Micro:bit** — projetos e utilidades.'))
 .addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('### Studio\n**Panel Builder** — painéis personalizados.\n**Form Builder** — formulários interativos.\n**Command Builder** — comandos personalizados.\n**Action Builder** — ações dos componentes.\n**Meus projetos** — biblioteca e versões.'))
 .addSeparatorComponents(panelSeparator()).addActionRowComponents(menu('home','Selecione uma ferramenta',[{label:'Server Builder',value:'server'},{label:'Automation Builder',value:'automation'},{label:'Micro:bit',value:'microbit'},...modes,{label:'Meus projetos',value:'library'}]));
 return {...payload(container),files};
}
function library(store:StudioStore,g:string,u:string){
 const items=store.list(g,u),c=base('MEUS PROJETOS','Seus rascunhos são privados. '+items.length+'/10 projetos.');
 if(items.length)c.addActionRowComponents(menu('open','Abrir projeto',items.map(p=>({label:p.draft.name,value:p.id,description:'Versão '+p.revision}))));
 c.addActionRowComponents(menu('new','Criar projeto',modes)).addActionRowComponents(row(button('import','Importar JSON'),button('publications','Publicações'),button('responses','Respostas')));
 return payload(c);
}
const token=(p:Project)=>p.id+':'+p.revision;
function editor(p:Project){
 const c=base(p.draft.name,'**Versão:** '+p.revision+' • '+p.draft.blocks.length+'/12 componentes\n**Comando:** '+(p.draft.slug?'.studio '+p.draft.slug:'Não configurado'));
 c.addTextDisplayComponents(panelText(p.draft.blocks.map((b,i)=>(i+1)+'. **'+labels[b.kind]+'**'+(b.label?' — '+neutral(b.label):'')).join('\n')))
 .addSeparatorComponents(panelSeparator()).addActionRowComponents(menu('add:'+token(p),'Adicionar componente',kinds.map(k=>({label:labels[k],value:k}))))
 .addActionRowComponents(menu('block:'+token(p),'Editar ou reorganizar componente',p.draft.blocks.map((b,i)=>({label:(i+1)+'. '+labels[b.kind]+' '+b.label.slice(0,60),value:String(i)}))))
 .addActionRowComponents(row(button('preview:'+token(p),'Prévia',ButtonStyle.Primary),button('settings:'+token(p),'Configurar'),button('versions:'+token(p),'Versões'),button('publish:'+token(p),'Publicar')))
 .addActionRowComponents(row(button('duplicate:'+token(p),'Duplicar'),button('export:'+token(p),'Exportar'),button('deleteask:'+token(p),'Excluir',ButtonStyle.Danger),button('library','Biblioteca')));
 return payload(c);
}
function blockEditor(p:Project,index:number){
 const b=p.draft.blocks[index];if(!b)throw new RuleError('Componente inválido.');
 return payload(base('EDITAR COMPONENTE','**'+labels[b.kind]+'**\n'+neutral(b.label)+'\n'+neutral(b.value.slice(0,400)))
 .addActionRowComponents(row(button('edit:'+token(p)+':'+index,'Editar').setDisabled(b.kind==='divisoria'),button('up:'+token(p)+':'+index,'Subir').setDisabled(index===0),button('down:'+token(p)+':'+index,'Descer').setDisabled(index===p.draft.blocks.length-1),button('remove:'+token(p)+':'+index,'Remover',ButtonStyle.Danger)))
 .addActionRowComponents(row(button('back:'+token(p),'Voltar'))));
}
function input(id:string,label:string,max:number,value='',long=false,required=true){const b=new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(long?TextInputStyle.Paragraph:TextInputStyle.Short).setMaxLength(max).setRequired(required);if(value)b.setValue(value);return new ActionRowBuilder<TextInputBuilder>().addComponents(b);}
function blockModal(p:Project,kind:BlockKind,index=-1){
 const b=index<0?undefined:p.draft.blocks[index];
 const m=new ModalBuilder().setCustomId(ns+'saveblock:'+token(p)+':'+kind+':'+index).setTitle(labels[kind]);
 m.addComponents(input('label',kind==='titulo'?'Título':'Nome / rótulo',80,b?.label??''));
 if(kind!=='titulo')m.addComponents(input('value',kind==='formulario'?'Perguntas (uma por linha)':kind==='imagem'||kind==='link'?'URL HTTPS':kind==='resposta'?'Resposta privada':'Texto',kind==='texto'?1800:kind==='resposta'?1000:kind==='formulario'?240:500,b?.value??'',true));
 return m;
}
export function renderDraft(draft:Draft,id:string,preview=false,commandCopy=false){
 const d=validateDraft(draft),c=new ContainerBuilder();
 for(const [i,b] of d.blocks.entries()){
  if(b.kind==='titulo')c.addTextDisplayComponents(panelText('## '+neutral(b.label)));
  if(b.kind==='texto')c.addTextDisplayComponents(panelText(b.value.replace(/@/g,'@\u200b')));
  if(b.kind==='divisoria')c.addSeparatorComponents(panelSeparator());
  if(b.kind==='imagem')c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(b.value).setDescription(b.label)));
  if(b.kind==='link')c.addActionRowComponents(row(new ButtonBuilder().setLabel(b.label).setStyle(ButtonStyle.Link).setURL(b.value)));
  if(b.kind==='resposta'||b.kind==='formulario')c.addActionRowComponents(row(button('run:'+id+':'+i,b.label).setDisabled(preview||commandCopy)));
 }
 if(!d.blocks.some(b=>['titulo','texto','imagem'].includes(b.kind)))c.addTextDisplayComponents(panelText('## '+neutral(d.name)));
 if(preview)c.addTextDisplayComponents(panelText('-# Prévia privada • Ações reais desativadas.')).addActionRowComponents(row(button('library','Voltar à biblioteca')));
 return payload(c);
}
type StudioInteraction=ButtonInteraction|StringSelectMenuInteraction|ModalSubmitInteraction;
const answer=(i:StudioInteraction,p:ReturnType<typeof payload>)=>i.reply({...p,flags:privateFlags});
function selected(i:StudioInteraction){if(!i.isStringSelectMenu()||i.values.length!==1)throw new RuleError('Seleção inválida.');return i.values[0];}
const locks=new Set<string>();
export class Studio{
 private store:StudioStore;private blocked:(g:string,c:string)=>boolean;private panels?:ToolPanelStore;
 constructor(store:StudioStore,blocked:(g:string,c:string)=>boolean,panels?:ToolPanelStore){this.store=store;this.blocked=blocked;this.panels=panels;}
 close(){this.store.close();}
 async refreshPanels(client:import('discord.js').Client){
  if(!client.isReady())return 0;
  let refreshed=0;
  for(const guild of client.guilds.cache.values()){
   for(const pub of this.store.allPublications(guild.id)){
    if(this.blocked(guild.id,pub.channel))continue;
    try{
     const channel=await guild.channels.fetch(pub.channel,{force:true});
     if(channel?.type!==ChannelType.GuildText)continue;
     const me=guild.members.me??await guild.members.fetchMe();
     if(!channel.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory]))continue;
     const old=await channel.messages.fetch(pub.message).catch(error=>{if(error&&typeof error==='object'&&'code' in error&&Number(error.code)===10008)return null;throw error;});
     if(old&&old.author.id!==client.user?.id)continue;
     const payload=renderDraft(pub.draft,pub.id,false,true);
     const posted=old?await old.edit({...payload,attachments:[]}):await channel.send(payload);
     this.store.updatePublicationMessage(guild.id,pub.id,channel.id,posted.id);
     refreshed++;
    }catch(error){console.warn('[Auto-Recovery] Publicação Studio indisponível: '+(error instanceof Error?error.name:'falha'));}
   }
  }
  return refreshed;
 }
 async command(m:Message<true>){
  const text=m.content.trim();
  if(/^\.painel\s+ferramentas$/i.test(text)){
   try{authorizePanelPublication(m.author.id,m.member?.permissions.has(P.ManageGuild)??false);if(this.blocked(m.guildId,m.channelId)||m.channel.type!==ChannelType.GuildText||!m.channel.permissionsFor(m.guild.roles.everyone)?.has(P.ViewChannel))throw new RuleError('Use um canal público de texto.');if(!m.deletable)throw new RuleError('Conceda Gerenciar mensagens ao Nyvox.');const posted=await m.channel.send(toolsPanel(m.channel.permissionsFor(m.client.user.id)?.has(P.AttachFiles)??false));this.panels?.set(m.guildId,'tools',m.channelId,posted.id);if(!await removeInvocation(m))await m.author.send(staffPanelNotice('Painel publicado','Não consegui apagar o comando.')).catch(()=>{});}catch(e){await m.author.send(staffPanelNotice('Não foi possível publicar',e instanceof RuleError?e.message:'Confira as permissões.')).catch(()=>{});}return true;
  }
  const match=/^\.studio\s+([a-z0-9-]{1,24})$/i.exec(text);if(!match)return false;
  const pub=this.store.command(m.guildId,match[1].toLowerCase());if(!pub)return false;
  // Command responses are restricted to their approved publication channel; interactive actions are disabled on copies.
  if(pub.channel!==m.channelId||this.blocked(m.guildId,m.channelId)||!m.channel.isSendable())return true;
  await m.channel.send(renderDraft(pub.draft,pub.id,false,true));return true;
 }
 async interaction(raw:Interaction){
  if(!(raw.isButton()||raw.isStringSelectMenu()||raw.isModalSubmit())||!raw.customId.startsWith(ns))return false;
  const i=raw;try{
   if(!i.guildId||!i.guild||!i.channelId||i.user.bot||this.blocked(i.guildId,i.channelId))throw new RuleError('Use as ferramentas em um canal permitido do servidor.');
   const g=i.guildId,u=i.user.id,[action,id,rev,extra,last]=i.customId.slice(ns.length).split(':');
   if(action==='home'){
    const value=selected(i);
    if(value==='server'||value==='automation'||value==='microbit'){const p=value==='server'?serverPanelPayload(false):value==='automation'?automationPanel(false):microbitPanel(false);await i.reply({...p,flags:privateFlags});return true;}
    if(value==='library'){await answer(i,library(this.store,g,u));return true;}
    if(!modes.some(m=>m.value===value))throw new RuleError('Ferramenta inválida.');
    await answer(i,editor(this.store.create(g,u,template(value))));return true;
   }
   if(action==='library'){await answer(i,library(this.store,g,u));return true;}
   if(action==='new'){const value=selected(i);if(!modes.some(m=>m.value===value))throw new RuleError('Modelo inválido.');await answer(i,editor(this.store.create(g,u,template(value))));return true;}
   if(action==='open'){await answer(i,editor(this.store.get(g,u,selected(i))));return true;}
   if(action==='import'&&i.isButton()){await i.showModal(new ModalBuilder().setCustomId(ns+'importsave').setTitle('Importar modelo').addComponents(input('json','JSON do projeto (até 4000 caracteres)',4000,'',true)));return true;}
   if(action==='importsave'&&i.isModalSubmit()){let d:unknown;try{d=JSON.parse(i.fields.getTextInputValue('json'));}catch{throw new RuleError('JSON inválido.');}await answer(i,editor(this.store.create(g,u,validateDraft(d))));return true;}
   if(action==='publications'){
    const items=this.store.publications(g,u),c=base('PUBLICAÇÕES',items.length?'Selecione uma publicação para desativar seus comandos e ações.':'Nenhuma publicação.');
    if(items.length)c.addActionRowComponents(menu('revoke','Desativar publicação',items.map(x=>({label:x.slug||x.id,value:x.id,description:'Canal '+x.channel}))));
    await answer(i,payload(c));return true;
   }
   if(action==='revoke'){authorizePanelPublication(u,i.memberPermissions?.has(P.ManageGuild)??false);const pub=this.store.published(g,selected(i));if(!pub||pub.owner!==u)throw new RuleError('Publicação inválida.');if(!this.store.revoke(g,u,pub.id))throw new RuleError('Publicação indisponível.');await i.reply(notice('Publicação desativada','Comando e ações desativados. Remova a mensagem antiga manualmente.'));return true;}
   if(action==='responses'){
    const rows=this.store.responses(g,u),c=base('RESPOSTAS DE FORMULÁRIOS',rows.length?'Exportação privada das últimas '+rows.length+' respostas.':'Nenhuma resposta registrada.');
    if(rows.length)c.addFileComponents(new FileBuilder().setURL('attachment://respostas-studio.json'));
    c.addActionRowComponents(row(button('clearask','Limpar respostas',ButtonStyle.Danger)));
    await i.reply({...payload(c),flags:privateFlags,...(rows.length?{files:[{attachment:Buffer.from(JSON.stringify(rows,null,2)),name:'respostas-studio.json'}]}:{})});return true;
   }
   if(action==='clearask'){await answer(i,payload(base('LIMPAR RESPOSTAS','Esta ação apaga suas respostas armazenadas.').addActionRowComponents(row(button('clear','Confirmar exclusão',ButtonStyle.Danger),button('library','Cancelar')))));return true;}
   if(action==='clear'){this.store.clearResponses(g,u);await i.reply(notice('Respostas excluídas','Registro removido.'));return true;}
   if(action==='run'||action==='submitform'){
    const pub=this.store.published(g,id),index=Number(rev),b=pub?.draft.blocks[index];
    if(!pub||!b||pub.channel!==i.channelId||!Number.isInteger(index))throw new RuleError('Ação indisponível.');
    if(action==='run'&&i.isButton()){
     if(i.message.id!==pub.message||i.message.author.id!==i.client.user.id)throw new RuleError('Publicação inválida.');
     if(b.kind==='resposta'){await i.reply(notice(b.label,b.value.replace(/@/g,'@\u200b')));return true;}
     if(b.kind==='formulario'){
      const q=b.value.split('\n').map(x=>x.trim()).filter(Boolean),m=new ModalBuilder().setCustomId(ns+'submitform:'+id+':'+index+':'+u).setTitle('Formulário • respostas ao criador');
      q.forEach((v,j)=>m.addComponents(input('q'+j,v,300,'',true)));
      await i.showModal(m);return true;
     }
    }
    if(action==='submitform'&&i.isModalSubmit()&&extra===u&&b.kind==='formulario'&&i.message?.id===pub.message){
     const questions=b.value.split('\n').map(x=>x.trim()).filter(Boolean),answers=questions.map((q,j)=>({question:q,answer:i.fields.getTextInputValue('q'+j).trim()}));
     if(answers.some(x=>!x.answer||x.answer.length>300||/\b(?:mfa\.[\w-]{20,}|sk-[\w-]{20,}|[\w-]{24,}\.[\w-]{6,}\.[\w-]{20,})\b/.test(x.answer)))throw new RuleError('Não envie credenciais ou respostas vazias.');
     this.store.form(i.id,id,g,pub.owner,u,JSON.stringify(answers));await i.reply(notice('Formulário enviado','Respostas registradas para o criador autorizado, por até 30 dias.'));return true;
    }
    throw new RuleError('Ação inválida.');
   }
   const p=this.store.get(g,u,id);
   if(!Number.isInteger(Number(rev))||p.revision!==Number(rev))throw new RuleError('Versão desatualizada. Abra o projeto pela biblioteca.');
   const save=(d:Draft)=>this.store.save(g,u,id,p.revision,d);
   if(action==='back'){await answer(i,editor(p));return true;}
   if(action==='preview'){await answer(i,renderDraft(p.draft,p.id,true));return true;}
   if(action==='settings'&&i.isButton()){await i.showModal(new ModalBuilder().setCustomId(ns+'savesettings:'+token(p)).setTitle('Configurar projeto').addComponents(input('name','Nome do projeto',80,p.draft.name),input('slug','Nome do comando (opcional)',24,p.draft.slug,false,false)));return true;}
   if(action==='savesettings'&&i.isModalSubmit()){await answer(i,editor(save({...p.draft,name:i.fields.getTextInputValue('name'),slug:i.fields.getTextInputValue('slug')})));return true;}
   if(action==='add'){const kind=selected(i) as BlockKind;if(!kinds.includes(kind))throw new RuleError('Tipo inválido.');if(kind==='divisoria'){await answer(i,editor(save({...p.draft,blocks:[...p.draft.blocks,{kind,label:'',value:''}]})));return true;}if(!i.isStringSelectMenu())throw new RuleError('Ação inválida.');await i.showModal(blockModal(p,kind));return true;}
   if(action==='block'){await answer(i,blockEditor(p,Number(selected(i))));return true;}
   if(action==='edit'&&i.isButton()){const index=Number(extra),b=p.draft.blocks[index];if(!b||b.kind==='divisoria')throw new RuleError('Componente inválido.');await i.showModal(blockModal(p,b.kind,index));return true;}
   if(action==='saveblock'&&i.isModalSubmit()){
    const kind=extra as BlockKind,index=Number(last),blocks=[...p.draft.blocks];if(!kinds.includes(kind)||kind==='divisoria'||!Number.isInteger(index)||index<-1||index>=blocks.length||(index>=0&&blocks[index].kind!==kind))throw new RuleError('Componente inválido.');
    const b={kind,label:i.fields.getTextInputValue('label'),value:kind==='titulo'?'':i.fields.getTextInputValue('value')};
    if(index===-1)blocks.push(b);else blocks[index]=b;await answer(i,editor(save({...p.draft,blocks})));return true;
   }
   if(['up','down','remove'].includes(action)){
    const index=Number(extra),blocks=[...p.draft.blocks];if(!Number.isInteger(index)||!blocks[index])throw new RuleError('Componente inválido.');
    if(action==='remove')blocks.splice(index,1);else{const other=index+(action==='up'?-1:1);if(!blocks[other])throw new RuleError('Posição inválida.');[blocks[index],blocks[other]]=[blocks[other],blocks[index]];}
    await answer(i,editor(save({...p.draft,blocks})));return true;
   }
   if(action==='versions'){await answer(i,payload(base('HISTÓRICO DE VERSÕES','Restaure uma versão anterior como nova revisão.').addActionRowComponents(menu('restore:'+token(p),'Escolher versão',this.store.versions(p).map(v=>({label:'Versão '+v,value:String(v)}))))));return true;}
   if(action==='restore'){await answer(i,editor(this.store.restore(g,u,id,p.revision,Number(selected(i)))));return true;}
   if(action==='duplicate'){await answer(i,editor(this.store.create(g,u,{...p.draft,name:('Cópia de '+p.draft.name).slice(0,80),slug:''})));return true;}
   if(action==='export'){const c=base('MODELO EXPORTADO','Arquivo JSON do projeto.').addFileComponents(new FileBuilder().setURL('attachment://studio-projeto.json'));await i.reply({...payload(c),flags:privateFlags,files:[{attachment:Buffer.from(JSON.stringify(p.draft)),name:'studio-projeto.json'}]});return true;}
   if(action==='deleteask'){await answer(i,payload(base('EXCLUIR RASCUNHO','Publicações existentes não serão apagadas.').addActionRowComponents(row(button('delete:'+token(p),'Excluir',ButtonStyle.Danger),button('back:'+token(p),'Cancelar')))));return true;}
   if(action==='delete'){this.store.remove(g,u,id,p.revision);await answer(i,library(this.store,g,u));return true;}
   if(action==='publish'||action==='confirm'){
    authorizePanelPublication(u,i.memberPermissions?.has(P.ManageGuild)??false);
    const channel=await i.guild.channels.fetch(i.channelId,{force:true});
    if(!channel||channel.type!==ChannelType.GuildText||!channel.permissionsFor(i.guild.roles.everyone)?.has(P.ViewChannel)||this.blocked(g,channel.id))throw new RuleError('Publique somente em canal público autorizado.');
    if(action==='publish'){await answer(i,payload(base('CONFIRMAR PUBLICAÇÃO','Canal: <#'+channel.id+'>\nO formulário informa que as respostas serão disponibilizadas ao criador. A publicação usa uma cópia desta versão.').addActionRowComponents(row(button('confirm:'+token(p),'Publicar nesta sala',ButtonStyle.Primary),button('back:'+token(p),'Cancelar')))));return true;}
    if(locks.has(g+':'+u))throw new RuleError('Publicação em andamento.');
    locks.add(g+':'+u);try{
     await i.deferReply({flags:MessageFlags.Ephemeral});
     if(p.draft.slug&&this.store.command(g,p.draft.slug))throw new RuleError('Nome de comando já publicado.');
     const publication=randomBytes(8).toString('hex');
     const data=renderDraft(p.draft,publication);
     if(p.draft.blocks.some(b=>b.kind==='formulario'))data.components[0].addTextDisplayComponents(panelText('-# Formulários: respostas visíveis ao criador autorizado por até 30 dias. Não envie senhas, documentos ou informações sensíveis.'));
     const msg=await channel.send({...data,nonce:i.id,enforceNonce:true});
     try{this.store.publish(p,publication,channel.id,msg.id);}catch(e){await msg.delete().catch(()=>{});throw e;}
     await i.editReply(staffPanelNotice('Painel publicado','Disponível em <#'+channel.id+'>.'));
    }finally{locks.delete(g+':'+u);}return true;
   }
   throw new RuleError('Ação desconhecida.');
  }catch(e){const body=e instanceof RuleError?e.message:'Não foi possível concluir a operação.';if(i.deferred||i.replied)await i.editReply(staffPanelNotice('Studio',body)).catch(()=>{});else await i.reply(notice('Studio',body)).catch(()=>{});}
  return true;
 }
}
