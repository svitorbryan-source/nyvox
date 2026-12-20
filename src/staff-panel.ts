import {containerPayload} from './container-view.ts';
import {DatabaseSync} from 'node:sqlite';
import {ActionRowBuilder,ChannelType,ContainerBuilder,EmbedBuilder,MediaGalleryBuilder,MediaGalleryItemBuilder,MessageFlags,PermissionFlagsBits as P,StringSelectMenuBuilder} from 'discord.js';
import type {Client,Guild,Message,StringSelectMenuInteraction,TextChannel} from 'discord.js';
import {RuleError} from './economy.ts';
import {authorizePanelPublication} from './owners.ts';
import {removeInvocation} from './command-cleanup.ts';
import {panelText,panelSeparator} from './panel-style.ts';
const noMentions={parse:[] as []},prefix='nyvox:staff:commands',maxBanner=4*1024*1024;
type Entry={command:string;description:string;permission:string};
type Category={id:string;title:string;emoji:string;entries:Entry[]};
const e=(command:string,description:string,permission:string):Entry=>({command,description,permission});
export const STAFF_CATEGORIES:Category[]=[
 {id:'punicoes',title:'Punições',emoji:'🔨',entries:[
  e('.ban @membro motivo','Banir com confirmação','Banir membros'),
  e('.unban ID motivo','Remover banimento','Banir membros'),
  e('.kick @membro motivo','Expulsar membro','Expulsar membros'),
  e('.mute @membro 10m motivo','Silenciar por um período','Moderar membros'),
  e('.unmute @membro motivo','Remover silenciamento','Moderar membros'),
  e('.warn @membro motivo','Registrar advertência','Moderar membros'),
  e('.warnings @membro','Consultar advertências','Moderar membros'),
  e('.fakeban @membro','Simular banimento (sem punir)','Moderar membros'),
  e('.punicaorapida','Alternar confirmação dos próprios bans','Banir membros')]},
 {id:'canais',title:'Canais',emoji:'💬',entries:[
  e('.lock','Bloquear envio para @everyone','Administrador'),
  e('.unlock','Restaurar a permissão anterior','Administrador'),
  e('.clear 20','Apagar até 50 mensagens elegíveis','Gerenciar mensagens'),
  e('.clear @membro 20','Limpar mensagens de um membro','Gerenciar mensagens'),
  e('.slowmode 10','Ativar modo lento; 0 desativa','Gerenciar canais'),
  e('.hide','Ocultar canal de @everyone','Administrador'),
  e('.unhide','Restaurar visibilidade anterior','Administrador'),
  e('.renamecanal #canal nome','Renomear canal','Gerenciar canais'),
  e('.topic #canal texto','Alterar tópico','Gerenciar canais')]},
 {id:'membros',title:'Membros',emoji:'👥',entries:[
  e('.up @membro @cargo','Adicionar cargo','Gerenciar cargos'),
  e('.removercargo @membro @cargo','Remover cargo','Gerenciar cargos'),
  e('.nick @membro nome','Alterar apelido; reset restaura','Gerenciar apelidos'),
  e('.userinfo @membro','Consultar informações do membro','Acesso ao canal'),
  e('.avatar @membro','Visualizar avatar','Acesso ao canal')]},
 {id:'administracao',title:'Administração',emoji:'⚙️',entries:[
  e('.abrir vagas','Abrir recrutamento','Donos + Gerenciar servidor'),
  e('.fechar vagas','Fechar recrutamento','Donos + Gerenciar servidor'),
  e('.painel vagas','Publicar recrutamento','Donos + Gerenciar servidor'),
  e('.logs status','Consultar configuração dos logs','Gerenciar servidor'),
  e('.announce texto','Publicar comunicado','Gerenciar servidor'),
  e('.painel rankvoice','Publicar ranking de voz','Gerenciar servidor'),
  e('.painel tempvoice ID_CALL ID_CATEGORIA','Configurar salas temporárias','Gerenciar servidor'),
  e('.painel staff','Publicar central da staff','Donos + Gerenciar servidor'),
  e('.rank staff [@cargo]','Publicar ranking da equipe','Donos + Gerenciar servidor'),
  e('.ping','Consultar latência de resposta','Acesso ao canal')]}
];
type Banner={ext:string;data:Buffer};
type Config={guild:string;channel:string;message:string;ext:string|null;image:Uint8Array|null};
export function bannerExtension(data:Buffer){
 if(data.length<12||data.length>maxBanner)return undefined;
 if(data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&data.toString('ascii',12,16)==='IHDR')return 'png';
 if(data[0]===255&&data[1]===216&&data[2]===255&&data.at(-2)===255&&data.at(-1)===217)return 'jpg';
 if(['GIF87a','GIF89a'].includes(data.toString('ascii',0,6)))return 'gif';
 if(data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP')return 'webp';
 return undefined;
}
export class StaffPanelStore{
 private db:DatabaseSync;
 constructor(path:string){this.db=new DatabaseSync(path);this.db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS nyvox_staff_panel(guild TEXT PRIMARY KEY,channel TEXT NOT NULL,message TEXT NOT NULL,ext TEXT,image BLOB,explicit INTEGER NOT NULL DEFAULT 0);");try{this.db.exec('ALTER TABLE nyvox_staff_panel ADD COLUMN explicit INTEGER NOT NULL DEFAULT 0;');}catch{}}
 close(){this.db.close();}
 get(g:string){return this.db.prepare('SELECT * FROM nyvox_staff_panel WHERE guild=?').get(g) as Config|undefined;}
 banner(g:string):Banner|undefined{const r=this.get(g) as (Config&{explicit?:number})|undefined;if(!r?.image||!r.ext||r.explicit!==1)return;const data=Buffer.from(r.image);return bannerExtension(data)===r.ext?{ext:r.ext,data}:undefined;}
 save(g:string,c:string,m:string,banner?:Banner){if(banner&&bannerExtension(banner.data)!==banner.ext)throw new RuleError('Banner inválido.');this.db.prepare('INSERT INTO nyvox_staff_panel(guild,channel,message,ext,image,explicit) VALUES (?,?,?,?,?,?) ON CONFLICT(guild) DO UPDATE SET channel=excluded.channel,message=excluded.message,ext=excluded.ext,image=excluded.image,explicit=excluded.explicit').run(g,c,m,banner?.ext??null,banner?.data??null,Number(Boolean(banner)));}
 current(g:string,c:string,m:string){const r=this.get(g);return r?.channel===c&&r.message===m;}
}
async function uploadBanner(m:Message<true>):Promise<Banner|undefined>{
 const files=[...m.attachments.values()];if(!files.length)return;
 if(files.length!==1)throw new RuleError('Anexe apenas o banner da Noryx, de até 4 MB.');
 const a=files[0],url=new URL(a.url);
 if(a.size>maxBanner||url.protocol!=='https:'||!['cdn.discordapp.com','media.discordapp.net'].includes(url.hostname)||url.username||url.password||url.port)throw new RuleError('Envie uma imagem pelo Discord, de até 4 MB.');
 const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok||!response.body)throw new RuleError('Não consegui baixar o banner.');
 const reader=response.body.getReader(),parts:Buffer[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBanner){await reader.cancel();throw new RuleError('O banner excede 4 MB.');}parts.push(Buffer.from(value));}}finally{reader.releaseLock();}
 const data=Buffer.concat(parts),ext=bannerExtension(data);if(!ext)throw new RuleError('Envie uma imagem PNG, JPG, WEBP ou GIF válida.');return {ext,data};
}
export function staffPanelView(banner?:Banner){
 const c=new ContainerBuilder().setAccentColor(0xb91c1c),files=banner?[{name:'noryx-staff.'+banner.ext,attachment:banner.data}]:[];
 if(files.length)c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://'+files[0].name).setDescription('Banner da Noryx')));
 c.addTextDisplayComponents(panelText('# 🎄 CENTRAL DA STAFF | VEXORA\n❄️ Bem-vindo à central de comandos da equipe. Selecione uma categoria para consultar os comandos disponíveis. 🎁'))
 .addSeparatorComponents(panelSeparator())
 .addTextDisplayComponents(panelText('🔨 **Punições**\n💬 **Canais**\n👥 **Membros**\n⚙️ **Administração**'))
 .addSeparatorComponents(panelSeparator())
 .addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(prefix).setPlaceholder('🎄 Selecione uma categoria').addOptions(STAFF_CATEGORIES.map(c=>({label:c.title,value:c.id,emoji:c.emoji,description:'Consultar comandos de '+c.title.toLowerCase()})))))
;
 return {components:[c],files,flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
export function staffCategoryView(id:string){
 const c=STAFF_CATEGORIES.find(c=>c.id===id);if(!c)throw new RuleError('Categoria inválida.');
 return new EmbedBuilder().setTitle(c.emoji+' '+c.title).setColor(0xb91c1c).setDescription('Comandos de consulta. Cada ação exige as permissões e a hierarquia correspondentes.').addFields(c.entries.map(x=>({name:x.command,value:x.description+'\nPermissão: '+x.permission}))).setFooter({text:'Vexora • Central da staff'});
}
export function privateStaffChannel(c:TextChannel,me:import('discord.js').GuildMember){
 const everyone=c.permissionsFor(c.guild.roles.everyone);
 return Boolean(everyone&&!everyone.has(P.ViewChannel)&&c.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory,P.EmbedLinks]));
}
const publishing=new Set<string>();
export async function staffPanelCommand(m:Message<true>,store:StaffPanelStore,blocked:(g:string,c:string)=>boolean){
 if(!/^\.\s*painel\s+staff(?:\s|$)/i.test(m.content))return false;
 if(!m.channel.isSendable())return true;
 const g=m.guild;
 try{
  if(!/^\.\s*painel\s+staff\s*$/i.test(m.content))throw new RuleError('Use .painel staff no canal privado da equipe.');
  const actor=await g.members.fetch({user:m.author.id,force:true});authorizePanelPublication(actor.id,actor.permissions.has(P.ManageGuild));
  if(publishing.has(g.id))throw new RuleError('O painel já está sendo publicado.');
  publishing.add(g.id);
  try{
   const c=await g.channels.fetch(m.channelId,{force:true}),me=await g.members.fetchMe({force:true});
   if(c?.type!==ChannelType.GuildText||blocked(g.id,c.id)||!privateStaffChannel(c,me)||!c.permissionsFor(actor)?.has(P.ViewChannel))throw new RuleError('Use um canal exclusivo da staff, com Ver canal negado para @everyone e acesso ao Nyvox.');
   const uploaded=await uploadBanner(m),banner=uploaded??store.banner(g.id);
   if(banner&&!c.permissionsFor(me)?.has(P.AttachFiles))throw new RuleError('Conceda Anexar arquivos ao Nyvox neste canal.');
   const old=store.get(g.id),payload=staffPanelView(banner);
   if(!await removeInvocation(m))throw new RuleError('Conceda Gerenciar mensagens ao Nyvox.');
   const previous=old?.channel===c.id?await c.messages.fetch(old.message).catch(()=>null):null;
   if(previous?.author.id===me.id){await previous.edit({...payload,attachments:[]});store.save(g.id,c.id,previous.id,banner);}
   else{const posted=await c.send({...payload,nonce:m.id,enforceNonce:true});store.save(g.id,c.id,posted.id,banner);if(old&&old.channel!==c.id){const last=await g.channels.fetch(old.channel).catch(()=>null);if(last?.type===ChannelType.GuildText){const oldMessage=await last.messages.fetch(old.message).catch(()=>null);if(oldMessage?.author.id===me.id)await oldMessage.delete().catch(()=>{});}}}
  }finally{publishing.delete(g.id);}
 }catch(err){await m.channel.send({content:err instanceof RuleError?'⚠️ '+err.message:'❌ Não foi possível publicar a central da staff.',allowedMentions:noMentions}).catch(()=>{});}
 return true;
}
export async function staffPanelInteraction(i:StringSelectMenuInteraction,store:StaffPanelStore,blocked:(g:string,c:string)=>boolean){
 if(i.customId!==prefix)return false;
 try{
  if(!i.guild||!i.channelId||i.user.bot||!store.current(i.guild.id,i.channelId,i.message.id)||i.message.author.id!==i.client.user.id)throw new RuleError('Painel inválido ou desatualizado.');
  await i.deferReply({flags:MessageFlags.Ephemeral});
  const c=await i.guild.channels.fetch(i.channelId,{force:true}),me=await i.guild.members.fetchMe({force:true}),member=await i.guild.members.fetch({user:i.user.id,force:true});
  if(c?.type!==ChannelType.GuildText||blocked(i.guild.id,c.id)||!privateStaffChannel(c,me)||!c.permissionsFor(member)?.has(P.ViewChannel))throw new RuleError('Acesso restrito à central privada da staff.');
  if(i.values.length!==1)throw new RuleError('Selecione uma categoria.');
  await i.editReply({...containerPayload([staffCategoryView(i.values[0])]),allowedMentions:noMentions});
 }catch(err){const content=err instanceof RuleError?'⚠️ '+err.message:'❌ Não foi possível consultar os comandos.';if(i.deferred||i.replied)await i.editReply({content,allowedMentions:noMentions}).catch(()=>{});else await i.reply({content,flags:MessageFlags.Ephemeral,allowedMentions:noMentions}).catch(()=>{});}
 return true;
}


export async function refreshStaffPanels(
 client:Client,
 store:StaffPanelStore,
 blocked:(guild:string,channel:string)=>boolean
){
 let updated=0,failed=0;
 if(!client.isReady())return {updated,failed};
 for(const guild of client.guilds.cache.values()){
  const config=store.get(guild.id);
  if(!config||blocked(guild.id,config.channel))continue;
  try{
   const channel=await guild.channels.fetch(config.channel,{force:true});
   if(channel?.type!==ChannelType.GuildText||!privateStaffChannel(channel,guild.members.me??await guild.members.fetchMe()))continue;
   const me=guild.members.me??await guild.members.fetchMe();
   if(!channel.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory]))continue;
   const current=await channel.messages.fetch(config.message).catch(error=>{
    if(error&&typeof error==='object'&&'code' in error&&error.code===10008)return null;
    throw error;
   });
   if(current&&current.author.id!==client.user?.id)continue;
   const banner=store.banner(guild.id);
   const payload=staffPanelView(banner);
   const posted=current?await current.edit({...payload,attachments:[]}):await channel.send(payload);
   store.save(guild.id,channel.id,posted.id,banner);
   updated++;
   console.log('[Auto-Recovery] Central da staff atualizada em '+guild.id+'.');
  }catch(error){
   failed++;
   console.warn('[Auto-Recovery] Central da staff indisponível: '+(error instanceof Error?error.name:'falha'));
  }
 }
 return {updated,failed};
}
