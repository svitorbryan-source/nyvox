import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {ChannelType,PermissionFlagsBits as P,MessageFlags,SlashCommandBuilder} from 'discord.js';
import type {Client,ChatInputCommandInteraction,Guild,TextChannel,NewsChannel} from 'discord.js';
import {panelHeader,panelSeparator,panelText} from './panel-style.ts';
import {VERSION,RELEASE,releaseReady,versionCompare} from './release.ts';
import {RuleError} from './economy.ts';
type Config={guild:string;channel:string;enabled:number;last_version:string|null;role:string|null};
export const changelogDefinition=new SlashCommandBuilder().setName('changelog').setDescription('Canal automático de atualizações do Nyvox').setDMPermission(false).setDefaultMemberPermissions(P.ManageGuild)
 .addSubcommand(s=>s.setName('configurar').setDescription('Ative a publicação de atualizações neste canal').addRoleOption(o=>o.setName('cargo').setDescription('Cargo opcional para notificar')))
 .addSubcommand(s=>s.setName('status').setDescription('Veja onde e qual versão foi publicada'))
 .addSubcommand(s=>s.setName('desativar').setDescription('Desative as atualizações automáticas'));
export class ChangelogStore {
 private db:DatabaseSync;
 constructor(path:string){
  if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});
  this.db=new DatabaseSync(path);
  this.db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS nyvox_changelog(guild TEXT PRIMARY KEY,channel TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,last_version TEXT,role TEXT); CREATE TABLE IF NOT EXISTS nyvox_changelog_sent(guild TEXT NOT NULL,version TEXT NOT NULL,message TEXT NOT NULL,PRIMARY KEY(guild,version));');
 }
 close(){this.db.close();}
 get(g:string){return this.db.prepare('SELECT * FROM nyvox_changelog WHERE guild=?').get(g) as Config|undefined;}
 list(){return this.db.prepare('SELECT * FROM nyvox_changelog WHERE enabled=1').all() as Config[];}
 configure(g:string,c:string,role:string|null=null){this.db.prepare('INSERT INTO nyvox_changelog(guild,channel,enabled,role) VALUES (?,?,1,?) ON CONFLICT(guild) DO UPDATE SET channel=excluded.channel,enabled=1,role=excluded.role').run(g,c,role);}
 disable(g:string){this.db.prepare('UPDATE nyvox_changelog SET enabled=0 WHERE guild=?').run(g);}
 sent(g:string,v:string){return Boolean(this.sentMessage(g,v));}
 sentMessage(g:string,v:string){return (this.db.prepare('SELECT message FROM nyvox_changelog_sent WHERE guild=? AND version=?').get(g,v) as {message:string}|undefined)?.message;}
 shouldPublish(c:Config,v=VERSION){return c.enabled===1&&!this.sent(c.guild,v)&&(!c.last_version||versionCompare(v,c.last_version)===1);}
 mark(g:string,v:string,m:string){
  this.db.exec('BEGIN IMMEDIATE');
  try{this.db.prepare('INSERT OR IGNORE INTO nyvox_changelog_sent VALUES (?,?,?)').run(g,v,m);
   const previous=this.get(g)?.last_version;
   if(!previous||versionCompare(v,previous)===1)this.db.prepare('UPDATE nyvox_changelog SET last_version=? WHERE guild=?').run(v,g);
   this.db.exec('COMMIT');
  }catch(e){this.db.exec('ROLLBACK');throw e;}
 }
}
export function changelogName(name:string){
 return /^(?:change|changelog(?:s)?|chancelog(?:s)?)$/i.test(name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\p{L}\p{N}]/gu,''));
}
export function changelogPayload(allowBanner=true,now=Date.now(),role?:string,author?:{id:string;avatar:string}){
 const {container,files}=panelHeader('changelog','Nova Atualização / New Update — Nyvox',author?.avatar,allowBanner);
 const marker='Nyvox • Release '+VERSION;
 container.addTextDisplayComponents(panelText('> **Versão / Version:** '+VERSION+' • <t:'+Math.floor(now/1000)+':R>'))
 .addSeparatorComponents(panelSeparator())
 .addTextDisplayComponents(panelText('\x60\x60\x60diff\n'+RELEASE.pt.map(x=>'+ '+x).join('\n')+'\n\x60\x60\x60'))
 .addTextDisplayComponents(panelText('English (United States)'))
 .addTextDisplayComponents(panelText('\x60\x60\x60diff\n'+RELEASE.en.map(x=>'+ '+x).join('\n')+'\n\x60\x60\x60'))
 .addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('-# '+marker+' • Publicado por / Posted by '+(author?'<@'+author.id+'>':'Nyvox')+' • <t:'+Math.floor(now/1000)+':f>'));
 return {components:role?[panelText('<@&'+role+'>'),container]:[container],files,flags:MessageFlags.IsComponentsV2 as const,allowedMentions:{parse:[] as [],roles:role?[role]:[]}};
}
const busy=new Set<string>();
function eligible(ch:unknown):ch is TextChannel|NewsChannel{return Boolean(ch&&typeof ch==='object'&&'type' in ch&&(ch.type===ChannelType.GuildText||ch.type===ChannelType.GuildAnnouncement));}
async function canPublish(g:Guild,ch:TextChannel|NewsChannel){
 const me=g.members.me??await g.members.fetchMe();
 return ch.guild.id===g.id&&Boolean(ch.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory]));
}
export async function publishChangelog(g:Guild,store:ChangelogStore){
 if(busy.has(g.id)||!releaseReady())return false;
 busy.add(g.id);
 try{
  const cfg=store.get(g.id);if(!cfg||!store.shouldPublish(cfg))return false;
  const ch=await g.channels.fetch(cfg.channel,{force:true});
  if(!eligible(ch)||!await canPublish(g,ch))return false;
  // A stale process or a changed configuration must never post to a former destination.
  const latest=store.get(g.id);if(!latest||latest.channel!==ch.id||!store.shouldPublish(latest))return false;
  const recent=await ch.messages.fetch({limit:50});
  const old=recent.find(m=>m.author.id===g.client.user.id&&JSON.stringify(m.components.map(c=>c.toJSON())).includes('Nyvox • Release '+VERSION+' •'));
  if(old){store.mark(g.id,VERSION,old.id);return false;}
  const me=g.members.me??await g.members.fetchMe();
  const role=latest.role&&g.roles.cache.get(latest.role);
  const ping=role&&role.id!==g.id&&(role.mentionable||ch.permissionsFor(me)?.has(P.MentionEveryone))?role.id:undefined;
  const nonce=createHash('sha256').update('nyvox-changelog:'+g.id+':'+VERSION).digest('hex').slice(0,24);
  const message=await ch.send({...changelogPayload(ch.permissionsFor(me)?.has(P.AttachFiles)??false,Date.now(),ping,{id:g.client.user.id,avatar:g.client.user.displayAvatarURL({size:128})}),nonce,enforceNonce:true});
  store.mark(g.id,VERSION,message.id);return true;
 }finally{busy.delete(g.id);}
}
// Never guess a destination outside the configured Vexora server.
async function discoverChangelog(g:Guild,store:ChangelogStore){
 if(store.get(g.id))return;
 const configured=process.env.VEXORA_GUILD_ID?.trim();
 if(configured?configured!==g.id:!/(?:^|[^\p{L}\p{N}])vexora(?:$|[^\p{L}\p{N}])/iu.test(g.name))return;
 const channels=await g.channels.fetch();
 const candidates=[...channels.values()].filter((c):c is TextChannel|NewsChannel=>eligible(c)&&changelogName(c.name));
 if(candidates.length!==1||!await canPublish(g,candidates[0])||store.get(g.id))return;
 store.configure(g.id,candidates[0].id);
}
export async function manualChangelog(g:Guild,store:ChangelogStore){
 if(!releaseReady())throw new RuleError('As notas desta versão ainda não estão disponíveis.');
 await discoverChangelog(g,store);
 const cfg=store.get(g.id);
 if(!cfg||!cfg.enabled)throw new RuleError('Configure ou reative o canal com /changelog configurar.');
 if(store.sent(g.id,VERSION))return {status:'already' as const,channel:cfg.channel};
 if(!store.shouldPublish(cfg))throw new RuleError('Esta versão não pode substituir uma versão mais recente.');
 const posted=await publishChangelog(g,store);
 const latest=store.get(g.id);
 if(posted)return {status:'posted' as const,channel:latest?.channel??cfg.channel};
 if(store.sent(g.id,VERSION))return {status:'already' as const,channel:latest?.channel??cfg.channel};
 throw new RuleError('Não foi possível publicar agora. Confira as permissões do canal ou tente novamente.');
}
// A wording-only revision must edit the existing release instead of announcing a fake new version.
const revised=new Set<string>();
export async function refreshCurrentChangelog(g:Guild,store:ChangelogStore){
 const cfg=store.get(g.id),id=store.sentMessage(g.id,VERSION);
 if(!releaseReady()||!cfg?.enabled||cfg.last_version!==VERSION||!id||busy.has(g.id))return false;
 const key=g.id+':'+cfg.channel+':'+id;if(revised.has(key))return false;
 busy.add(g.id);
 try{
  const ch=await g.channels.fetch(cfg.channel,{force:true});
  if(!eligible(ch)||!await canPublish(g,ch))return false;
  const msg=await ch.messages.fetch(id).catch(()=>null);
  if(!msg||msg.author.id!==g.client.user.id)return false;
  const marker='Nyvox • Release '+VERSION+' •',body=JSON.stringify(msg.components.map(c=>c.toJSON()));
  if(!body.includes(marker))return false;
  const pt=RELEASE.pt.map(x=>'+ '+x).join('\n'),en=RELEASE.en.map(x=>'+ '+x).join('\n');
  if(body.includes(JSON.stringify('\x60\x60\x60diff\n'+pt+'\n\x60\x60\x60').slice(1,-1))&&body.includes(JSON.stringify('\x60\x60\x60diff\n'+en+'\n\x60\x60\x60').slice(1,-1))){revised.add(key);return false;}
  const latest=store.get(g.id);if(!latest?.enabled||latest.channel!==ch.id||latest.last_version!==VERSION||store.sentMessage(g.id,VERSION)!==id)return false;
  const me=g.members.me??await g.members.fetchMe();
  const payload=changelogPayload(ch.permissionsFor(me)?.has(P.AttachFiles)??false,msg.createdTimestamp,undefined,{id:g.client.user.id,avatar:g.client.user.displayAvatarURL({size:128})});
  await msg.edit({...payload,attachments:[],allowedMentions:{parse:[]}});
  revised.add(key);return true;
 }finally{busy.delete(g.id);}
}
let autoRunning=false;
export async function autoChangelogs(client:Client,store:ChangelogStore){
 if(autoRunning)return;
 autoRunning=true;
 try{
  for(const g of client.guilds.cache.values()){
   try{
    await discoverChangelog(g,store);
    if(!await publishChangelog(g,store))await refreshCurrentChangelog(g,store);
   }catch{console.warn('Nyvox: publicação de changelog indisponível; será tentada novamente.');}
  }
 }finally{autoRunning=false;}
}
export async function changelogInteraction(i:ChatInputCommandInteraction,store:ChangelogStore){
 if(i.commandName!=='changelog')return false;
 try{
  if(!i.guild||!i.memberPermissions?.has(P.ManageGuild))throw new RuleError('Somente quem pode gerenciar o servidor pode configurar changelogs.');
  const sub=i.options.getSubcommand(),g=i.guild;
  if(sub==='desativar'){store.disable(g.id);if(!store.get(g.id)){store.configure(g.id,i.channelId);store.disable(g.id);}await i.reply({content:'Atualizações automáticas desativadas.',flags:MessageFlags.Ephemeral});return true;}
  if(sub==='status'){const c=store.get(g.id);await i.reply({content:c?(c.enabled?'Ativo':'Desativado')+' · <#'+c.channel+'> · Última versão: '+(c.last_version??'nenhuma'):'Nenhum canal configurado.',flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}});return true;}
  if(sub!=='configurar')throw new RuleError('Comando inválido.');
  await i.deferReply({flags:MessageFlags.Ephemeral});
  const ch=await g.channels.fetch(i.channelId,{force:true});
  if(!eligible(ch)||!await canPublish(g,ch))throw new RuleError('Use em um canal de texto ou anúncios onde o Nyvox possa enviar e ler mensagens.');
  const role=i.options.getRole('cargo');if(role?.id===g.id)throw new RuleError('Não use @everyone como cargo de atualizações.');
  store.configure(g.id,ch.id,role?.id??null);
  const posted=await publishChangelog(g,store);
  await i.editReply({content:'Canal configurado: <#'+ch.id+'>. '+(posted?'Atualização atual publicada.':'A versão atual não será duplicada; novas versões serão publicadas automaticamente.'),allowedMentions:{parse:[]}});
 }catch(e){const msg=e instanceof RuleError?e.message:'Não foi possível concluir. Confira as permissões do canal.';if(i.deferred||i.replied)await i.editReply(msg).catch(()=>{});else await i.reply({content:msg,flags:MessageFlags.Ephemeral}).catch(()=>{});}
 return true;
}
