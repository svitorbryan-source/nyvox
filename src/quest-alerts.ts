import {DatabaseSync} from 'node:sqlite';
import {ContainerBuilder,MediaGalleryBuilder,MediaGalleryItemBuilder,ActionRowBuilder,ButtonBuilder,ButtonStyle,MessageFlags,ChannelType,PermissionFlagsBits as P,escapeMarkdown} from 'discord.js';
import type {Client,Message} from 'discord.js';
import {panelText,panelSeparator,staffPanelNotice} from './panel-style.ts';
import {authorizePanelPublication} from './owners.ts';
import {removeInvocation} from './command-cleanup.ts';
import {RuleError} from './economy.ts';

const PRIMARY='https://api.discordquest.com/api/quests';
const FALLBACK='https://discord-is.fun/data/quests.json';
const object=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const str=(v:unknown)=>typeof v==='string'?v.trim().slice(0,240):'';
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>0?v:0;
const date=(v:unknown)=>Date.parse(str(v));
const safeText=(s:string)=>escapeMarkdown(s.replace(/https?:\/\/\S+/gi,'[link omitido]').replace(/[<>@\x00-\x1f]/g,' ').slice(0,240));
const types:Record<string,string>={WATCH_VIDEO:'Assistir vídeo',WATCH_VIDEO_ON_MOBILE:'Assistir vídeo no celular',PLAY_ON_DESKTOP:'Jogar no computador',PLAY_ON_DESKTOP_V2:'Jogar no computador',PLAY_ON_XBOX:'Jogar no Xbox',PLAY_ON_PLAYSTATION:'Jogar no PlayStation',STREAM_ON_DESKTOP:'Transmitir jogo',PLAY_ACTIVITY:'Jogar atividade',ACHIEVEMENT_IN_GAME:'Conquista no jogo',ACHIEVEMENT_IN_ACTIVITY:'Conquista na atividade'};
type Task={type:string,target:number};
export type QuestNotice={id:string,name:string,game:string,publisher:string,starts:number,expires:number,tasks:Task[],rewards:string[],image?:string};
function image(id:string,raw:unknown){
 const s=str(raw);
 const relative=s.startsWith('quests/')?s:'quests/'+id+'/'+s;
 const p=s.startsWith('https://cdn.discordapp.com/')?s.slice('https://cdn.discordapp.com/'.length):relative;
 return new RegExp('^quests/'+id+'/[A-Za-z0-9_-]+\\.(?:png|jpg|jpeg|webp|gif)$','i').test(p)?'https://cdn.discordapp.com/'+p:undefined;
}
export function normalizeQuests(raw:unknown,now=Date.now()):QuestNotice[]{
 const root=object(raw),rows=Array.isArray(raw)?raw:Array.isArray(root.quests)?root.quests:null;
 if(!rows)throw new Error('Formato de missões inválido');
 const out=new Map<string,QuestNotice>();
 for(const entry of rows){
  const row=object(entry),nested=object(row.config),c=Object.keys(nested).length?nested:row;
  const id=str(row.id)||str(c.id),messages=object(c.messages),application=object(c.application),assets=object(c.assets);
  const name=str(messages.quest_name)||str(c.name)||str(application.name);
  const starts=date(c.starts_at??c.starts),expires=date(c.expires_at??c.expires);
  if(!/^\d{17,20}$/.test(id)||!name||!Number.isFinite(starts)||!Number.isFinite(expires)||starts>now||expires<=now||row.preview===true||c.preview===true||c.share_policy==='not_shareable')continue;
  const taskConfig=object(c.task_config_v2??c.task_config),tasksRaw=taskConfig.tasks??c.tasks;
  const tasks:Task[]=(Array.isArray(tasksRaw)?tasksRaw.map(v=>['',v] as const):Object.entries(object(tasksRaw))).flatMap(([key,v])=>{const t=object(v),type=str(t.type)||key;return /^[A-Z_0-9]{1,60}$/.test(type)?[{type,target:num(t.target)}]:[];}).slice(0,6);
  const r=object(c.rewards_config).rewards??c.rewards;
  const rewards=Array.isArray(r)?[...new Set(r.flatMap(v=>{const x=object(v),orbs=num(x.orb_quantity??x.orbs);const n=orbs?orbs+' Orbs':str(object(x.messages).name)||str(x.name);return n?[n]:[];}))].slice(0,6):[];
  if(!tasks.length||!rewards.length)continue;
  out.set(id,{id,name,game:str(messages.game_title)||str(c.game),publisher:str(messages.game_publisher)||str(c.publisher),starts,expires,tasks,rewards,image:image(id,assets.hero??assets.quest_bar_hero??c.hero)});
 }
 return [...out.values()].sort((a,b)=>b.starts-a.starts||b.id.localeCompare(a.id));
}
function taskText(t:Task){
 const label=types[t.type]??'Consultar requisitos no Discord';
 if(!t.target)return label;
 if(t.type.startsWith('ACHIEVEMENT'))return label+' (meta '+t.target+')';
 if(!Object.hasOwn(types,t.type))return label;
 const seconds=Math.floor(t.target),minutes=Math.floor(seconds/60),rest=seconds%60;
 return label+' — '+(minutes?minutes+' min':'')+(rest?(minutes?' ':'')+rest+' s':'');
}
export function questPayload(q:QuestNotice,source:string){
 const c=new ContainerBuilder().addTextDisplayComponents(panelText('## 🎯 Nova missão disponível')).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('### '+safeText(q.name)+(q.game&&q.game!==q.name?'\n'+safeText(q.game):'')+'\n\n**Tipo e tarefa**\n'+q.tasks.map(taskText).join('\n')+'\n\n**Publicador**\n'+(q.publisher?safeText(q.publisher):'Não informado')+'\n\n**Recompensa anunciada**\n'+q.rewards.map(safeText).join(' / ')+'\n\n**Disponível até**\n<t:'+Math.floor(q.expires/1000)+':f> · <t:'+Math.floor(q.expires/1000)+':R>'));
 if(q.image)c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(q.image).setDescription('Imagem da missão')));
 c.addSeparatorComponents(panelSeparator()).addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setLabel('Ver missões').setStyle(ButtonStyle.Link).setURL('https://discord.com/quests'))).addTextDisplayComponents(panelText('-# Nyvox • Fonte comunitária: '+source+'. Disponibilidade e elegibilidade variam por conta e região. Consulte o Discord.'));
 return {components:[c],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:{parse:[] as []}};
}
export class QuestStore{
 private db:DatabaseSync;
 constructor(path:string){this.db=new DatabaseSync(path);this.db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS quest_channels(guild TEXT PRIMARY KEY,channel TEXT NOT NULL,initialized INTEGER NOT NULL DEFAULT 0); CREATE TABLE IF NOT EXISTS quest_seen(guild TEXT NOT NULL,id TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(guild,id));');}
 close(){this.db.close()}
 set(g:string,c:string){this.db.prepare('INSERT INTO quest_channels(guild,channel) VALUES(?,?) ON CONFLICT(guild) DO UPDATE SET channel=excluded.channel').run(g,c)}
 disable(g:string){this.db.prepare('DELETE FROM quest_channels WHERE guild=?').run(g)}
 list(){return this.db.prepare('SELECT guild,channel,initialized FROM quest_channels').all() as {guild:string,channel:string,initialized:number}[]}
 get(g:string){return this.list().find(x=>x.guild===g)}
 seen(g:string,id:string){return !!this.db.prepare('SELECT 1 FROM quest_seen WHERE guild=? AND id=?').get(g,id)}
 mark(g:string,q:QuestNotice){this.db.prepare('INSERT OR IGNORE INTO quest_seen VALUES(?,?,?)').run(g,q.id,q.expires)}
 baseline(g:string,quests:QuestNotice[]){this.db.exec('BEGIN IMMEDIATE');try{for(const q of quests.slice(3))this.mark(g,q);this.db.prepare('UPDATE quest_channels SET initialized=1 WHERE guild=?').run(g);this.db.exec('COMMIT')}catch(e){this.db.exec('ROLLBACK');throw e}}
 prune(now=Date.now()){this.db.prepare('DELETE FROM quest_seen WHERE expires<?').run(now-30*86400000)}
}
export async function fetchQuests(fetcher:typeof fetch=fetch,now=Date.now()){
 for(const [url,source] of [[PRIMARY,'DiscordQuest'],[FALLBACK,'Discord-is.fun']] as const){
  try{const r=await fetcher(url,{signal:AbortSignal.timeout(12000),redirect:'error',headers:{Accept:'application/json','User-Agent':'Nyvox-QuestAlerts/1.0'}});if(!r.ok)continue;const body=await r.text();if(body.length>8_000_000)continue;const raw:unknown=JSON.parse(body);
   if(source==='Discord-is.fun'){const stamp=date(object(raw).updatedAt);if(!Number.isFinite(stamp)||now-stamp>48*3600000)continue;}
   return {quests:normalizeQuests(raw,now),source};
  }catch{}
 }
 throw new Error('Fontes de missões indisponíveis');
}
type Blocked=(g:string,c:string)=>boolean;
export class QuestAlerts{
 private busy=false;private timer:ReturnType<typeof setInterval>|undefined;private stopped=false;
 private store:QuestStore;private blocked:Blocked;
 constructor(store:QuestStore,blocked:Blocked){this.store=store;this.blocked=blocked}
 start(client:Client){this.timer=setInterval(()=>{void this.poll(client)},15*60_000);this.timer.unref();void this.poll(client)}
 close(){this.stopped=true;if(this.timer)clearInterval(this.timer);this.store.close()}
 async poll(client:Client){if(this.busy||this.stopped||!client.isReady())return;this.busy=true;
 try{const destinations=this.store.list();if(!destinations.length)return;const {quests,source}=await fetchQuests();if(this.stopped)return;this.store.prune();
 for(const d of destinations){if(this.stopped)return;
  try{const target=await client.channels.fetch(d.channel);if(this.stopped)return;if(!target||target.type!==ChannelType.GuildText||target.guildId!==d.guild||this.blocked(d.guild,d.channel)||this.store.get(d.guild)?.channel!==d.channel)continue;
   if(!target.permissionsFor(client.user.id)?.has([P.ViewChannel,P.SendMessages,P.EmbedLinks]))continue;
   if(!d.initialized&&quests.length)this.store.baseline(d.guild,quests);
   for(const q of quests.filter(q=>!this.store.seen(d.guild,q.id)).slice(0,3)){
    if(this.stopped||this.store.get(d.guild)?.channel!==d.channel)break;
    await target.send(questPayload(q,source));if(this.stopped)return;this.store.mark(d.guild,q);
   }
  }catch{console.warn('Nyvox Quests: não foi possível publicar no canal configurado.')}
 }
 }catch{console.warn('Nyvox Quests: fontes temporariamente indisponíveis.')}finally{this.busy=false}
 }
 async command(m:Message){const match=/^\.\s*missoes(?:\s+(.*))?$/i.exec(m.content.normalize('NFD').replace(/[\u0300-\u036f]/g,''));if(!match||!m.inGuild())return false;
 try{authorizePanelPublication(m.author.id,m.member?.permissions.has(P.ManageGuild)??false);if(!m.deletable)throw new RuleError('Conceda Gerenciar mensagens ao Nyvox.');
 const arg=(match[1]??'ativar').trim().toLowerCase();let notice:string;
 if(arg==='desativar'){this.store.disable(m.guildId);notice='Alertas desativados neste servidor.'}
 else if(arg==='status'){const d=this.store.get(m.guildId);notice=d?'Canal configurado: <#'+d.channel+'>. Consulta a cada 15 minutos.':'Nenhum canal configurado.'}
 else if(arg==='ativar'){if(m.channel.type!==ChannelType.GuildText||this.blocked(m.guildId,m.channelId))throw new RuleError('Escolha um canal de texto público apropriado.');const p=m.channel.permissionsFor(m.client.user.id);if(!p?.has([P.ViewChannel,P.SendMessages,P.EmbedLinks]))throw new RuleError('Conceda Ver canal, Enviar mensagens e Inserir links ao Nyvox.');if(!m.channel.permissionsFor(m.guild.roles.everyone)?.has(P.ViewChannel))throw new RuleError('Escolha um canal visível aos membros.');this.store.set(m.guildId,m.channelId);notice='Alertas ativados neste canal. Até três missões atuais na primeira consulta; novas missões a cada 15 minutos.';void this.poll(m.client)}
 else throw new RuleError('Use .missões ativar, .missões status ou .missões desativar.');
 await removeInvocation(m);await m.author.send(staffPanelNotice('Nyvox • Missões',notice)).catch(()=>{});
 }catch(e){await m.author.send(staffPanelNotice('Nyvox • Missões',e instanceof RuleError?e.message:'Não foi possível configurar os alertas.')).catch(()=>{})}
 return true;
 }
}
