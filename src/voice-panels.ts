import {onClientReady} from './ready.ts';
import {DatabaseSync} from 'node:sqlite';
import {ActionRowBuilder,AttachmentBuilder,ButtonBuilder,ButtonStyle,ChannelType,ContainerBuilder,Events,MediaGalleryBuilder,MediaGalleryItemBuilder,MessageFlags,ModalBuilder,PermissionFlagsBits as P,SectionBuilder,ThumbnailBuilder,StringSelectMenuBuilder,TextInputBuilder,TextInputStyle,escapeMarkdown} from 'discord.js';
import type {Client,Guild,GuildMember,Message,VoiceChannel,VoiceState,ButtonInteraction,ModalSubmitInteraction,StringSelectMenuInteraction,TextChannel} from 'discord.js';
import {panelHeader,panelText,panelSeparator,panelArtwork} from './panel-style.ts';
import {removeInvocation} from './command-cleanup.ts';
import {RuleError} from './economy.ts';
import {requireNyvoxOwner} from './owners.ts';
type Config={guild:string;rankChannel:string;rankMessage:string;lobby:string;category:string;panelChannel:string;panelMessage:string};
type VoiceImage={name:string;data:Buffer};
type Room={guild:string;channel:string;owner:string};
type Session={guild:string;user:string;start:number};
const prefix='nyvox:temp:',noMentions={parse:[] as []},snow=/^\d{17,20}$/;
const idOf=(v:string)=>/^<#(\d{17,20})>$/.exec(v)?.[1]??(snow.test(v)?v:undefined);
const safe=(s:string)=>escapeMarkdown(s).replace(/@/g,'@\u200b').slice(0,100);
export function clock(ms:number){const s=Math.floor(Math.max(0,ms)/1000);return [Math.floor(s/3600),Math.floor(s%3600/60),s%60].map(x=>String(x).padStart(2,'0')).join(':');}
export class VoicePanelStore{
 private db:DatabaseSync;
 constructor(path:string){this.db=new DatabaseSync(path);this.db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS nyvox_voice_config(guild TEXT PRIMARY KEY,rankChannel TEXT NOT NULL DEFAULT '',rankMessage TEXT NOT NULL DEFAULT '',lobby TEXT NOT NULL DEFAULT '',category TEXT NOT NULL DEFAULT '',panelChannel TEXT NOT NULL DEFAULT '',panelMessage TEXT NOT NULL DEFAULT ''); CREATE TABLE IF NOT EXISTS nyvox_voice_totals(guild TEXT NOT NULL,user TEXT NOT NULL,ms INTEGER NOT NULL,PRIMARY KEY(guild,user)); CREATE TABLE IF NOT EXISTS nyvox_voice_optout(guild TEXT NOT NULL,user TEXT NOT NULL,PRIMARY KEY(guild,user)); CREATE TABLE IF NOT EXISTS nyvox_temp_rooms(guild TEXT NOT NULL,channel TEXT PRIMARY KEY,owner TEXT NOT NULL,UNIQUE(guild,owner)); CREATE TABLE IF NOT EXISTS nyvox_voice_panel_images(guild TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('temp','rank')),name TEXT NOT NULL,image BLOB NOT NULL,PRIMARY KEY(guild,kind));");}
 close(){this.db.close();}
 saveImage(g:string,kind:'temp'|'rank',image:VoiceImage){this.db.prepare('INSERT INTO nyvox_voice_panel_images VALUES(?,?,?,?) ON CONFLICT(guild,kind) DO UPDATE SET name=excluded.name,image=excluded.image').run(g,kind,image.name,image.data);}
 image(g:string,kind:'temp'|'rank'):VoiceImage|undefined{const row=this.db.prepare('SELECT name,image FROM nyvox_voice_panel_images WHERE guild=? AND kind=?').get(g,kind) as {name:string;image:Uint8Array}|undefined;return row?{name:row.name,data:Buffer.from(row.image)}:undefined;}
 config(g:string){return this.db.prepare('SELECT * FROM nyvox_voice_config WHERE guild=?').get(g) as Config|undefined;}
 configs(){return this.db.prepare('SELECT * FROM nyvox_voice_config').all() as Config[];}
 rank(g:string,c:string,m:string){this.db.prepare('INSERT INTO nyvox_voice_config(guild,rankChannel,rankMessage) VALUES(?,?,?) ON CONFLICT(guild) DO UPDATE SET rankChannel=excluded.rankChannel,rankMessage=excluded.rankMessage').run(g,c,m);}
 temp(g:string,l:string,c:string,p:string,m:string){this.db.prepare('INSERT INTO nyvox_voice_config(guild,lobby,category,panelChannel,panelMessage) VALUES(?,?,?,?,?) ON CONFLICT(guild) DO UPDATE SET lobby=excluded.lobby,category=excluded.category,panelChannel=excluded.panelChannel,panelMessage=excluded.panelMessage').run(g,l,c,p,m);}
 excluded(g:string,u:string){return Boolean(this.db.prepare('SELECT 1 FROM nyvox_voice_optout WHERE guild=? AND user=?').get(g,u));}
 opt(g:string,u:string,out:boolean){if(out){this.db.exec('BEGIN IMMEDIATE');try{this.db.prepare('INSERT OR IGNORE INTO nyvox_voice_optout VALUES(?,?)').run(g,u);this.db.prepare('DELETE FROM nyvox_voice_totals WHERE guild=? AND user=?').run(g,u);this.db.exec('COMMIT');}catch(e){this.db.exec('ROLLBACK');throw e;}}else this.db.prepare('DELETE FROM nyvox_voice_optout WHERE guild=? AND user=?').run(g,u);}
 add(g:string,u:string,ms:number){if(ms<=0||this.excluded(g,u))return;this.db.prepare('INSERT INTO nyvox_voice_totals VALUES(?,?,?) ON CONFLICT(guild,user) DO UPDATE SET ms=ms+excluded.ms').run(g,u,Math.floor(ms));}
 top(g:string){return this.db.prepare('SELECT user,ms FROM nyvox_voice_totals WHERE guild=? ORDER BY ms DESC,user LIMIT 50').all(g) as {user:string;ms:number}[];}
 room(g:string,c:string){return this.db.prepare('SELECT * FROM nyvox_temp_rooms WHERE guild=? AND channel=?').get(g,c) as Room|undefined;}
 owned(g:string,u:string){return this.db.prepare('SELECT * FROM nyvox_temp_rooms WHERE guild=? AND owner=?').get(g,u) as Room|undefined;}
 rooms(g:string){return this.db.prepare('SELECT * FROM nyvox_temp_rooms WHERE guild=?').all(g) as Room[];}
 create(g:string,c:string,u:string){this.db.prepare('INSERT INTO nyvox_temp_rooms VALUES(?,?,?)').run(g,c,u);}
 transfer(g:string,c:string,u:string){this.db.prepare('UPDATE nyvox_temp_rooms SET owner=? WHERE guild=? AND channel=?').run(u,g,c);}
 remove(g:string,c:string){this.db.prepare('DELETE FROM nyvox_temp_rooms WHERE guild=? AND channel=?').run(g,c);}
}
export function rankPanel(rows:{id:string;name:string;avatar:string;ms:number}[],now=Date.now(),art=false,retainedName?:string,uploaded?:AttachmentBuilder){
 const c=new ContainerBuilder().setAccentColor(0xb91c1c);
 const file=uploaded??(art&&!retainedName?panelArtwork('geral'):undefined),name=retainedName??file?.name;
 if(name)c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://'+name).setDescription('Nyvox')));

 c.addTextDisplayComponents(panelText('## 🎄 🎧 Call Rank\nNyvox • Top 10 por tempo em call\n\n**'+rows.length+' participantes exibidos** • Atualizado <t:'+Math.floor(now/1000)+':R>')).addSeparatorComponents(panelSeparator());
 for(const [i,r] of rows.slice(0,10).entries())c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(panelText('**'+(['🥇','🥈','🥉'][i]??'#'+String(i+1).padStart(2,'0'))+' '+safe(r.name)+'**\n<@'+r.id+'>\nTempo acumulado: **'+clock(r.ms)+'**')).setThumbnailAccessory(new ThumbnailBuilder().setURL(r.avatar)));
 if(!rows.length)c.addTextDisplayComponents(panelText('Nenhum tempo contabilizado ainda.'));
 c.addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('-# Atualizado a cada 5 minutos. Conta a presença em calls de voz acessíveis ao membro enquanto o bot está online, inclusive sessões abertas. Para sair do ranking e apagar seu tempo, use .rankvoice sair; para voltar, .rankvoice entrar.'));
 return {components:[c],files:file?[file]:[],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
const controls=[['rename','Renomear sala'],['private','Sala privada'],['public','Sala pública'],['lock','🔒 Bloquear'],['unlock','🔓 Desbloquear'],['kick','Kickar membro'],['transfer','Transferir dono'],['allow','Permitir membro'],['deny','Remover acesso'],['limit','Limite de usuários']] as const;
export function tempPanel(uploaded?:AttachmentBuilder){
 const {container:c}=panelHeader('geral','🔊 Gerenciador de Sala Temporária',undefined,false);
 if(uploaded)c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://'+uploaded.name).setDescription('Imagem do painel TempVoice')));
 const files=uploaded?[uploaded]:[];
 c.addTextDisplayComponents(panelText('> 🎄 Configure sua sala temporária com os controles abaixo.\n> ❄️ Você precisa ser o dono de uma sala ativa para usar. 🎁')).addSeparatorComponents(panelSeparator())
 .addTextDisplayComponents(panelText('**🎅 Controles disponíveis**\n**Renomear** — Altera o nome da sala.\n**Bloquear / Desbloquear** — Controla novas entradas.\n**Sala privada / pública** — Oculta ou exibe a sala.\n**Kickar** — Remove um membro da sala.\n**Transferir dono** — Passa o controle para outro membro.\n**Permitir / Remover acesso** — Gerencia membros autorizados.\n**Limite** — Número máximo de pessoas.\n\n-# As ações são aplicadas apenas à sua sala ativa. Administradores continuam com suas permissões.')).addSeparatorComponents(panelSeparator());
 const button=(id:typeof controls[number][0])=>new ButtonBuilder().setCustomId(prefix+id).setLabel(controls.find(x=>x[0]===id)![1]).setStyle(ButtonStyle.Secondary);
 for(const row of [['rename','private','public'],['lock','unlock'],['kick','transfer','allow'],['deny']] as const)c.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(row.map(button)));
 c.addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(prefix+'limit').setPlaceholder('🎄 Limite de usuários na sala...').addOptions(...[0,2,3,4,5,6,8,10,12,15,20,25,30,40,50,75,99].map(n=>({label:n===0?'Sem limite':n+' usuários',value:String(n)})),{label:'Personalizar (1 a 99)',value:'custom'})));
 return {components:[c],files,flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
export function eligibleVoice(v:VoiceState,store:VoicePanelStore){
 const c=v.channel,cfg=store.config(v.guild.id),member=v.member;
 if(!cfg?.rankChannel||!member||member.user.bot||c?.type!==ChannelType.GuildVoice||c.id===v.guild.afkChannelId||c.id===cfg.lobby)return false;
 const rankChannel=v.guild.channels.cache.get(cfg.rankChannel);
 // A visibility restriction on the ranking text channel must not disable voice-time tracking.
 // Evaluate the member's effective permissions in the voice channel, not only @everyone.
 return Boolean(rankChannel?.type===ChannelType.GuildText&&c.permissionsFor(member)?.has([P.ViewChannel,P.Connect])&&!store.excluded(v.guild.id,v.id));
}
const busy=new Set<string>();
async function commandImage(m:Message<true>,prefixName:'rankvoice-custom'|'tempvoice-custom'):Promise<VoiceImage|undefined>{
 const attachment=m.attachments.find(a=>a.contentType?.startsWith('image/')||/\.(png|jpe?g|gif|webp)$/i.test(a.name??''));
 if(!attachment)return undefined;
 const url=new URL(attachment.url);
 if(!['cdn.discordapp.com','media.discordapp.net'].includes(url.hostname))throw new RuleError('A imagem precisa ser anexada diretamente ao Discord.');
 const response=await fetch(url,{signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw new RuleError('Não foi possível baixar a imagem anexada.');
 const type=(response.headers.get('content-type')??attachment.contentType??'').split(';')[0].toLowerCase();
 const extensions:Record<string,string>={'image/png':'png','image/jpeg':'jpg','image/jpg':'jpg','image/gif':'gif','image/webp':'webp'};
 const ext=extensions[type];
 if(!ext)throw new RuleError('Use uma imagem PNG, JPG, GIF ou WEBP.');
 const declared=Number(response.headers.get('content-length')??0);
 if(declared>25*1024*1024)throw new RuleError('A imagem deve ter no máximo 25 MB.');
 const data=Buffer.from(await response.arrayBuffer());
 if(!data.length||data.length>25*1024*1024)throw new RuleError('A imagem deve ter no máximo 25 MB.');
 return {name:prefixName+'.'+ext,data};
}
export class VoicePanels{
 private sessions=new Map<string,Session>();
 private timer?:ReturnType<typeof setInterval>;
 private ticking=false;
 readonly store:VoicePanelStore;
 readonly blocked:(g:string,c:string)=>boolean;
 constructor(store:VoicePanelStore,blocked:(g:string,c:string)=>boolean){this.store=store;this.blocked=blocked;}
 close(){if(this.timer)clearInterval(this.timer);this.sessions.clear();this.store.close();}
 private key(g:string,u:string){return g+':'+u;}
 private flush(k:string,now:number){const s=this.sessions.get(k);if(s){this.store.add(s.guild,s.user,Math.max(0,now-s.start));this.sessions.delete(k);}}
 private sync(v:VoiceState,now=Date.now()){const k=this.key(v.guild.id,v.id);if(eligibleVoice(v,this.store)&&!this.blocked(v.guild.id,v.channelId!)){if(!this.sessions.has(k))this.sessions.set(k,{guild:v.guild.id,user:v.id,start:now});}else this.flush(k,now);}
 private sample(client:Client){const now=Date.now();for(const [k,s] of this.sessions){const g=client.guilds.cache.get(s.guild),v=g?.voiceStates.cache.get(s.user);if(g?.available&&v&&eligibleVoice(v,this.store)&&!this.blocked(g.id,v.channelId!)){this.flush(k,now);this.sessions.set(k,{...s,start:now});}else this.flush(k,now);}for(const g of client.guilds.cache.values())if(g.available)for(const v of g.voiceStates.cache.values())this.sync(v,now);}
 private async rankRows(g:Guild){const rows:{id:string;name:string;avatar:string;ms:number}[]=[];for(const r of this.store.top(g.id)){const m=g.members.cache.get(r.user)??await g.members.fetch(r.user).catch(()=>null);if(m&&!m.user.bot&&!this.store.excluded(g.id,m.id))rows.push({id:m.id,name:m.displayName,avatar:m.displayAvatarURL({size:64}),ms:r.ms});if(rows.length===10)break;}return rows;}
 private async rankUpdate(g:Guild){
  const cfg=this.store.config(g.id);if(!cfg?.rankChannel||!cfg.rankMessage)return;
  const c=await g.channels.fetch(cfg.rankChannel,{force:true}).catch(()=>null);
  if(c?.type!==ChannelType.GuildText||this.blocked(g.id,c.id)||!c.permissionsFor(g.roles.everyone)?.has(P.ViewChannel))return;
  const m=await c.messages.fetch(cfg.rankMessage).catch(()=>null);
  if(m?.author.id!==g.client.user.id||this.store.config(g.id)?.rankMessage!==m.id)return;
  const banner=m.attachments.find(a=>/^rankvoice-custom\.(png|jpe?g|gif|webp)$/i.test(a.name));
  const saved=this.store.image(g.id,'rank');
  const rows=await this.rankRows(g);
  if(this.store.config(g.id)?.rankMessage!==m.id)return;
  // Keep the current Discord attachment when available. If it disappeared, restore it from SQLite.
  const file=!banner&&saved?new AttachmentBuilder(saved.data,{name:saved.name}):undefined;
  const payload=rankPanel(rows,Date.now(),false,banner?.name??saved?.name,file);
  await m.edit({...payload,attachments:banner?[{id:banner.id}]:[]});
 }
 private async roomCategory(g:Guild,cfg:Config){const c=await g.channels.fetch(cfg.category,{force:true}),l=await g.channels.fetch(cfg.lobby,{force:true}),me=g.members.me??await g.members.fetchMe();
  if(c?.type!==ChannelType.GuildCategory||l?.type!==ChannelType.GuildVoice||l.parentId!==c.id||!c.permissionsFor(g.roles.everyone)?.has([P.ViewChannel,P.Connect])||!l.permissionsFor(g.roles.everyone)?.has([P.ViewChannel,P.Connect])||!c.permissionsFor(me)?.has([P.ManageChannels,P.ManageRoles,P.MoveMembers,P.ViewChannel,P.Connect])||!l.permissionsFor(me)?.has(P.MoveMembers)||this.blocked(g.id,l.id))throw new RuleError('Use uma categoria e call de entrada públicas, com Gerenciar canais, cargos e Mover membros para o Nyvox.');
  // A dedicated category avoids overriding staff/role-specific access policies.
  if(c.permissionOverwrites.cache.some(o=>o.id!==g.id&&o.id!==me.id))throw new RuleError('Use uma categoria exclusiva sem permissões especiais de outros cargos ou membros.');
  return {c,l,me};
 }
 private async createRoom(v:VoiceState){const g=v.guild,cfg=this.store.config(g.id),m=v.member;if(!cfg?.lobby||v.channelId!==cfg.lobby||!m||m.user.bot)return;
  const key=g.id+':create:'+m.id;if(busy.has(key))return;busy.add(key);
  try{const {c,me}=await this.roomCategory(g,cfg);if(m.voice.channelId!==cfg.lobby)return;
   const old=this.store.owned(g.id,m.id);
   if(old){const existing=await g.channels.fetch(old.channel).catch((e:unknown)=>{if(e&&typeof e==='object'&&'code' in e&&e.code===10003)return null;throw e;});if(existing?.type===ChannelType.GuildVoice&&existing.parentId===c.id&&existing.permissionsFor(m)?.has([P.ViewChannel,P.Connect])){await m.voice.setChannel(existing,'Nyvox • sala existente');return;}if(existing)return;this.store.remove(g.id,old.channel);}
   if(this.store.rooms(g.id).length>=25)return;
   const room=await g.channels.create({name:('Call de '+m.displayName).slice(0,95),type:ChannelType.GuildVoice,parent:c.id,permissionOverwrites:[...c.permissionOverwrites.cache.values()].map(o=>({id:o.id,type:o.type,allow:o.allow,deny:o.deny})),reason:'Nyvox • sala temporária'});
   try{this.store.create(g.id,room.id,m.id);await room.permissionOverwrites.edit(me,{ViewChannel:true,Connect:true,ManageChannels:true,ManageRoles:true,MoveMembers:true});await room.permissionOverwrites.edit(m,{ViewChannel:true,Connect:true,ManageChannels:true,ManageRoles:true,MoveMembers:true});if(m.voice.channelId!==cfg.lobby)throw new Error('membro saiu');await m.voice.setChannel(room,'Nyvox • sala temporária');}
   catch{if(!room.members.size){const deleted=await room.delete('Nyvox • criação cancelada').then(()=>true).catch(()=>false);if(deleted)this.store.remove(g.id,room.id);}}
  }catch{console.warn('Nyvox: criação de sala temporária indisponível.');}finally{busy.delete(key);}
 }
 private async clean(g:Guild,id:string){const r=this.store.room(g.id,id),cfg=this.store.config(g.id);if(!r||!cfg)return;const key=g.id+':room:'+id;if(busy.has(key))return;busy.add(key);
  try{const c=await g.channels.fetch(id,{force:true}).catch((e:unknown)=>{if(e&&typeof e==='object'&&'code' in e&&e.code===10003)this.store.remove(g.id,id);return null;});if(!c)return;if(c.type!==ChannelType.GuildVoice||c.parentId!==cfg.category)return;if(!c.members.size){await c.delete('Nyvox • sala temporária vazia');this.store.remove(g.id,id);}}
  catch{}finally{busy.delete(key);}
 }
 attach(client:Client){client.on(Events.VoiceStateUpdate,(a,b)=>{this.sync(b);if(a.channelId!==b.channelId){void this.createRoom(b);if(a.channelId)void this.clean(a.guild,a.channelId);}});
  client.on(Events.ShardDisconnect,()=>{const now=Date.now();for(const k of this.sessions.keys())this.flush(k,now);});client.on(Events.GuildDelete,g=>{for(const [k,s] of this.sessions)if(s.guild===g.id)this.sessions.delete(k);});
  const tick=async()=>{if(this.ticking||!client.isReady())return;this.ticking=true;try{this.sample(client);for(const cfg of this.store.configs()){const g=client.guilds.cache.get(cfg.guild);if(!g?.available)continue;await this.rankUpdate(g).catch(()=>{});for(const r of this.store.rooms(g.id))await this.clean(g,r.channel);}}finally{this.ticking=false;}};
  onClientReady(client,()=>{void tick();});this.timer=setInterval(()=>{void tick();},300000);this.timer.unref();
 }

 /** Configura e publica o painel TempVoice com validação dos canais e substituição segura. */
 async provisionTempPanel(client:Client,guildId:string,lobbyId:string,categoryId:string,panelId:string){
  const g=client.guilds.cache.get(guildId);if(!g)throw new RuleError('Servidor configurado não está disponível.');
  const cfg=this.store.config(guildId);
  if(cfg?.category&&cfg.category!==categoryId&&this.store.rooms(guildId).length)throw new RuleError('Há salas temporárias ativas na categoria anterior; não é seguro migrá-las automaticamente.');
  const channel=await g.channels.fetch(panelId,{force:true});
  if(channel?.type!==ChannelType.GuildText||this.blocked(guildId,panelId))throw new RuleError('Canal do painel TempVoice inválido ou bloqueado.');
  const me=g.members.me??await g.members.fetchMe();
  if(!channel.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory]))throw new RuleError('Nyvox sem acesso ao canal do painel TempVoice.');
  const history=await channel.messages.fetch({limit:100});
  const matches=[...history.values()].filter(message=>message.author.id===client.user?.id&&JSON.stringify(message.components.map(x=>x.toJSON())).includes('nyvox:temp:')).sort((a,b)=>a.createdTimestamp-b.createdTimestamp);
  const previous=cfg?.panelChannel===panelId&&cfg.panelMessage?await channel.messages.fetch(cfg.panelMessage).catch(()=>null):null;
  const canonical=previous?.author.id===client.user?.id?previous:matches[0]??null;
  const saved=this.store.image(guildId,'temp'),file=saved?new AttachmentBuilder(saved.data,{name:saved.name}):undefined;
  if(file&&!channel.permissionsFor(me)?.has(P.AttachFiles))throw new RuleError('Nyvox precisa de Anexar arquivos para publicar o banner TempVoice.');
  const payload=tempPanel(file);
  const posted=canonical?await canonical.edit({...payload,attachments:[]}):await channel.send(payload);
  this.store.temp(guildId,lobbyId,categoryId,panelId,posted.id);
  for(const duplicate of matches)if(duplicate.id!==posted.id)await duplicate.delete().catch(()=>{});
  await this.roomCategory(g,{guild:guildId,lobby:lobbyId,category:categoryId,panelChannel:panelId,panelMessage:posted.id,rankChannel:cfg?.rankChannel??'',rankMessage:cfg?.rankMessage??''});
  return {messageId:posted.id,oldRemoved:matches.length>1};
 }

 async refreshPanels(client:Client){
  let restored=0;
  for(const cfg of this.store.configs()){
   const g=client.guilds.cache.get(cfg.guild);if(!g?.available)continue;
   const restore=async(channelId:string,messageId:string,kind:'temp'|'rank')=>{
    if(!channelId||!messageId)return;
    const channel=await g.channels.fetch(channelId,{force:true}).catch((e:unknown)=>{if(e&&typeof e==='object'&&'code' in e&&e.code===10003)return null;throw e;});
    if(channel?.type!==ChannelType.GuildText||this.blocked(g.id,channel.id)||!channel.isSendable())return;
    const me=g.members.me??await g.members.fetchMe();
    if(!channel.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory]))return;
    const current=await channel.messages.fetch(messageId).catch((e:unknown)=>{if(e&&typeof e==='object'&&'code' in e&&e.code===10008)return null;throw e;});
    if(current&&current.author.id!==client.user?.id)return;
    const history=await channel.messages.fetch({limit:100});
    const signature=kind==='temp'?'nyvox:temp:':'nyvox:rankvoice';
    const matches=[...history.values()].filter(message=>message.author.id===client.user?.id&&JSON.stringify(message.components.map(x=>x.toJSON())).includes(signature)).sort((a,b)=>a.createdTimestamp-b.createdTimestamp);
    const canonical=current??matches[0]??null;
    const image=this.store.image(g.id,kind),file=image?new AttachmentBuilder(image.data,{name:image.name}):undefined;
    if(file&&!channel.permissionsFor(me)?.has(P.AttachFiles))return;
    const payload=kind==='temp'?tempPanel(file):rankPanel(await this.rankRows(g),Date.now(),false,image?.name,file);
    const posted=canonical?await canonical.edit({...payload,attachments:[]}):await channel.send(payload);
    if(kind==='temp')this.store.temp(g.id,cfg.lobby,cfg.category,channel.id,posted.id);
    else this.store.rank(g.id,channel.id,posted.id);
    for(const duplicate of matches)if(duplicate.id!==posted.id)await duplicate.delete().catch(()=>{});
    restored++;
   };
   if(cfg.panelChannel&&cfg.panelMessage)await restore(cfg.panelChannel,cfg.panelMessage,'temp');
   if(cfg.rankChannel&&cfg.rankMessage)await restore(cfg.rankChannel,cfg.rankMessage,'rank');
  }
  return restored;
 }
 async command(m:Message<true>){const match=/^\.\s*(rankvoice|tempvoice|painel\s+(?:rankvoice|tempvoice))(?:\s+([\s\S]*))?$/i.exec(m.content.trim());if(!match)return false;
  try{const name=match[1].toLowerCase().replace(/\s+/g,' '),args=(match[2]??'').trim().split(/\s+/).filter(Boolean),g=m.guild,c=m.channel;
   if(!c.isSendable())throw new RuleError('Canal incompatível.');
   if(name==='rankvoice'&&args.length===1&&['sair','entrar'].includes(args[0])){const out=args[0]==='sair';this.sessions.delete(this.key(g.id,m.author.id));this.store.opt(g.id,m.author.id,out);const v=g.voiceStates.cache.get(m.author.id);if(v&&!out)this.sync(v);await c.send({content:out?'Seu tempo foi removido do ranking.':'Você voltou a participar do ranking.',allowedMentions:noMentions});void this.rankUpdate(g).catch(()=>{});return true;}
   requireNyvoxOwner(m.author.id);
   const actor=await g.members.fetch({user:m.author.id,force:true}),me=await g.members.fetchMe();
   if(!actor.permissions.has(P.ManageGuild)||c.type!==ChannelType.GuildText||this.blocked(g.id,c.id)||!c.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ManageMessages,P.ReadMessageHistory])||!m.deletable)throw new RuleError('Gerenciar servidor e permissões de mensagens do Nyvox são necessários.');
   if(!c.permissionsFor(g.roles.everyone)?.has(P.ViewChannel))throw new RuleError('Publique em um canal público de texto.');
   const cfg=this.store.config(g.id);
   if(name.includes('rankvoice')){if(args.length===1&&args[0]==='desativar'){for(const [k,s] of this.sessions)if(s.guild===g.id)this.sessions.delete(k);this.store.rank(g.id,'','');await removeInvocation(m);await c.send({content:'Ranking de voz desativado. O tempo já salvo permanece disponível; cada membro pode apagá-lo com .rankvoice sair.',allowedMentions:noMentions});return true;}if(args.length)throw new RuleError('Use .painel rankvoice ou .rankvoice desativar.');
    const uploaded=await commandImage(m,'rankvoice-custom');
    if(uploaded&&!c.permissionsFor(me)?.has(P.AttachFiles))throw new RuleError('Conceda ao Nyvox a permissão Anexar arquivos neste canal.');
    if(uploaded)this.store.saveImage(g.id,'rank',uploaded);const saved=this.store.image(g.id,'rank'),file=saved?new AttachmentBuilder(saved.data,{name:saved.name}):undefined;const payload=rankPanel(await this.rankRows(g),Date.now(),false,saved?.name,file);const old=cfg?.rankChannel===c.id?await c.messages.fetch(cfg.rankMessage).catch(()=>null):null;
    const posted=old?.author.id===me.id?await old.edit({...payload,attachments:[]}):await c.send(payload);this.store.rank(g.id,c.id,posted.id);
    for(const v of g.voiceStates.cache.values())this.sync(v);
   }else{
    const lobby=args.length===2?idOf(args[0]):cfg?.lobby,category=args.length===2?idOf(args[1]):cfg?.category;
    if(!lobby||!category||args.length!==0&&args.length!==2)throw new RuleError('Use .painel tempvoice #call-de-entrada ID_DA_CATEGORIA.');
    if(cfg?.category&&cfg.category!==category&&this.store.rooms(g.id).length)throw new RuleError('Aguarde as salas temporárias existentes ficarem vazias antes de mudar de categoria.');
    const uploaded=await commandImage(m,'tempvoice-custom');
    if(uploaded&&!c.permissionsFor(me)?.has(P.AttachFiles))throw new RuleError('Conceda ao Nyvox a permissão Anexar arquivos neste canal.');
    if(uploaded)this.store.saveImage(g.id,'temp',uploaded);const saved=this.store.image(g.id,'temp'),file=saved?new AttachmentBuilder(saved.data,{name:saved.name}):undefined;
    const history=await c.messages.fetch({limit:100});
    const matches=[...history.values()].filter(message=>message.author.id===me.id&&JSON.stringify(message.components.map(x=>x.toJSON())).includes('nyvox:temp:')).sort((a,b)=>a.createdTimestamp-b.createdTimestamp);
    const stored=cfg?.panelChannel===c.id&&cfg.panelMessage?await c.messages.fetch(cfg.panelMessage).catch(()=>null):null;
    const canonical=stored?.author.id===me.id?stored:matches[0]??null;
    const payload=tempPanel(file),posted=canonical?await canonical.edit({...payload,attachments:[]}):await c.send(payload);
    this.store.temp(g.id,lobby,category,c.id,posted.id);
    for(const duplicate of matches)if(duplicate.id!==posted.id)await duplicate.delete().catch(()=>{});
    await this.roomCategory(g,{guild:g.id,lobby,category,panelChannel:c.id,panelMessage:posted.id,rankChannel:cfg?.rankChannel??'',rankMessage:cfg?.rankMessage??''});
   }
   await removeInvocation(m);
  }catch(e){if(m.channel.isSendable())await m.channel.send({content:e instanceof RuleError?e.message:'Não foi possível configurar o painel.',allowedMentions:noMentions}).catch(()=>{});}
  return true;
 }
 async interaction(i:ButtonInteraction|ModalSubmitInteraction|StringSelectMenuInteraction){if(!i.customId.startsWith(prefix))return false;
  let key:string|undefined;
  try{const g=i.guild,cfg=g&&this.store.config(g.id);if(!g||!cfg||!i.channelId||i.channelId!==cfg.panelChannel)throw new RuleError('Painel indisponível.');
   const message=i.isModalSubmit()?(i.isFromMessage()?i.message:null):i.message;if(!message||message.id!==cfg.panelMessage||message.author.id!==i.client.user.id)throw new RuleError('Painel antigo.');
   const action=i.customId.slice(prefix.length).split(':')[0],member=await g.members.fetch({user:i.user.id,force:true}),id=member.voice.channelId,r=id&&this.store.room(g.id,id);
   if(!id||!r||r.owner!==i.user.id)throw new RuleError('Você precisa ser o dono de uma sala temporária ativa.');
   const room=await g.channels.fetch(id,{force:true});if(room?.type!==ChannelType.GuildVoice||room.parentId!==cfg.category)throw new RuleError('Sala indisponível.');
   const needs=['rename','kick','transfer','allow','deny','limit'].includes(action),selected=i.isStringSelectMenu()&&action==='limit'&&i.values.length===1?i.values[0]:undefined;
   if((i.isButton()&&needs)||(i.isStringSelectMenu()&&selected==='custom')){await i.showModal(new ModalBuilder().setCustomId(prefix+action+':'+room.id).setTitle(controls.find(x=>x[0]===action)?.[1]??'Configurar sala').addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('value').setLabel(action==='rename'?'Novo nome':action==='limit'?'Limite (0 a 99; 0 = ilimitado)':'ID do membro').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(action==='rename'?95:20))));return true;}
   if(needs&&selected===undefined&&(!i.isModalSubmit()||i.customId!==prefix+action+':'+id))throw new RuleError('Formulário inválido.');
   if(!needs&&!i.isButton())throw new RuleError('Ação inválida.');
   const k=g.id+':room:'+id;if(busy.has(k))throw new RuleError('Aguarde a operação anterior.');busy.add(k);key=k;
   await i.deferReply({flags:MessageFlags.Ephemeral});const {c}=await this.roomCategory(g,cfg);
   if(member.voice.channelId!==id||this.store.room(g.id,id)?.owner!==i.user.id)throw new RuleError('Você não controla mais esta sala.');
   const reason='Nyvox • sala temporária • '+i.user.id;
   const value=i.isModalSubmit()?i.fields.getTextInputValue('value').trim():selected??'';
   if(action==='rename'){if(!value||value.length>95||/[\x00-\x1f]/.test(value))throw new RuleError('Nome inválido.');await room.setName(value,reason);}
   else if(action==='limit'){if(!/^\d{1,2}$/.test(value)||Number(value)>99)throw new RuleError('Limite entre 0 e 99.');await room.setUserLimit(Number(value),reason);}
   else if(['private','public','lock','unlock'].includes(action)){
    if(action==='private'||action==='lock')await room.permissionOverwrites.edit(member,{ViewChannel:true,Connect:true}, {reason});
    await room.permissionOverwrites.edit(g.roles.everyone,action==='private'?{ViewChannel:false,Connect:false}:action==='public'?{ViewChannel:true,Connect:true}:action==='lock'?{Connect:false}:{Connect:true},{reason});
    for(const v of g.voiceStates.cache.values())if(v.channelId===id)this.sync(v);
   }else if(['kick','transfer','allow','deny'].includes(action)){
    if(!snow.test(value)||value===member.id)throw new RuleError('Informe o ID de outro membro.');
    const target=await g.members.fetch({user:value,force:true});
    if(target.user.bot||target.id===g.ownerId||target.permissions.any([P.Administrator,P.ManageGuild,P.ModerateMembers,P.ManageChannels,P.MoveMembers]))throw new RuleError('Este membro está protegido.');
    if(action==='kick'||action==='transfer'){if(target.voice.channelId!==id)throw new RuleError('O membro precisa estar na sua sala.');}
    if(action==='kick')await target.voice.disconnect(reason);
    else if(action==='transfer'){if(!c.permissionsFor(target)?.has([P.ViewChannel,P.Connect]))throw new RuleError('O membro não possui acesso à categoria.');if(this.store.owned(g.id,target.id))throw new RuleError('O membro já possui uma sala.');await room.permissionOverwrites.edit(target,{ViewChannel:true,Connect:true},{reason});await room.permissionOverwrites.delete(member,reason);this.store.transfer(g.id,id,target.id);}
    else if(action==='allow'){if(!c.permissionsFor(target)?.has([P.ViewChannel,P.Connect]))throw new RuleError('O membro não possui acesso à categoria.');await room.permissionOverwrites.edit(target,{ViewChannel:true,Connect:true},{reason});}
    else{await room.permissionOverwrites.edit(target,{ViewChannel:false,Connect:false},{reason});if(target.voice.channelId===id)await target.voice.disconnect(reason);}
   }else throw new RuleError('Controle inválido.');
   await i.editReply({content:'✅ Sala atualizada.',allowedMentions:noMentions});
  }catch(e){const content=e instanceof RuleError?e.message:'Não foi possível alterar a sala. Confira as permissões do Nyvox.';if(i.deferred||i.replied)await i.editReply({content,allowedMentions:noMentions}).catch(()=>{});else await i.reply({content,flags:MessageFlags.Ephemeral,allowedMentions:noMentions}).catch(()=>{});}finally{if(key)busy.delete(key);}
  return true;
 }
}
