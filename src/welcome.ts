import {containerPayload} from './container-view.ts';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {ChannelType,EmbedBuilder,Events,PermissionFlagsBits as P,escapeMarkdown} from 'discord.js';
import type {Client,Guild,GuildMember,Message} from 'discord.js';
import {removeInvocation} from './command-cleanup.ts';
import {RuleError} from './economy.ts';
type Config={guild:string;channel:string;rules:string;enabled:number};
const noMentions={parse:[] as []};
export const welcomeIntentEnabled=()=>process.env.NYVOX_WELCOME_ENABLED!=='false';
export class WelcomeStore{
 private db:DatabaseSync;
 constructor(path:string){this.db=new DatabaseSync(path);this.db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS nyvox_welcome(guild TEXT PRIMARY KEY,channel TEXT NOT NULL,rules TEXT NOT NULL,enabled INTEGER NOT NULL);');}
 close(){this.db.close();}
 get(g:string){return this.db.prepare('SELECT * FROM nyvox_welcome WHERE guild=?').get(g) as Config|undefined;}
 configure(g:string,c:string,r:string){this.db.prepare('INSERT INTO nyvox_welcome VALUES (?,?,?,1) ON CONFLICT(guild) DO UPDATE SET channel=excluded.channel,rules=excluded.rules,enabled=1').run(g,c,r);}
 toggle(g:string,on:boolean){if(!this.db.prepare('UPDATE nyvox_welcome SET enabled=? WHERE guild=?').run(Number(on),g).changes)throw new RuleError('Configure primeiro as boas-vindas.');}
}
export function welcomeView(member:{id:string;name:string;avatar:string;count:number},rules:string,now=Date.now()){
 return new EmbedBuilder().setColor(0xb91c1c).setDescription('**🎄 Bem-vindo(a) ao Vexora, <@'+member.id+'>!**\n\nQue bom ter você aqui, '+escapeMarkdown(member.name).replace(/@/g,'@\u200b')+'.\nMembro nº '+member.count+'\n\n📜 Leia as regras em <#'+rules+'>').setThumbnail(member.avatar).setTimestamp(now).setFooter({text:'🎅 Vexora • Boas-vindas de Natal ❄️'});
}
const snow=/^(?:<#(\d{17,20})>|(\d{17,20}))$/;
export function parseWelcome(content:string){const m=/^\.\s*boas[- ]?vindas(?:\s+([\s\S]*))?$/i.exec(content.trim());if(!m)return null;const [action='status',...args]=(m[1]??'').trim().split(/\s+/).filter(Boolean);return {action:action.toLowerCase(),args};}
async function channels(g:Guild,c:string,r:string,blocked:(g:string,c:string)=>boolean){
 const [dest,rules]=await Promise.all([g.channels.fetch(c,{force:true}),g.channels.fetch(r,{force:true})]);const me=g.members.me??await g.members.fetchMe();
 if(dest?.type!==ChannelType.GuildText||rules?.type!==ChannelType.GuildText||dest.id===rules.id||blocked(g.id,dest.id)||blocked(g.id,rules.id)||!dest.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.EmbedLinks])||!dest.permissionsFor(g.roles.everyone)?.has(P.ViewChannel)||!rules.permissionsFor(g.roles.everyone)?.has(P.ViewChannel))throw new RuleError('Escolha canais públicos de texto distintos, com acesso de leitura e envio para o Nyvox.');
 return dest;
}
export async function welcomeCommand(m:Message<true>,store:WelcomeStore,blocked:(g:string,c:string)=>boolean){
 const parsed=parseWelcome(m.content);if(!parsed)return false;
 try{
  const actor=await m.guild.members.fetch({user:m.author.id,force:true});
  if(!actor.permissions.has(P.ManageGuild))throw new RuleError('Você precisa de Gerenciar servidor.');
  const {action,args}=parsed,g=m.guild;
  if(!m.channel.isSendable())throw new RuleError('Canal incompatível.');
  if(!await removeInvocation(m))throw new RuleError('Conceda Gerenciar mensagens ao Nyvox.');
  const reply=(content:string)=>m.channel.isSendable()?m.channel.send({content,allowedMentions:noMentions}):Promise.resolve();
  if(action==='configurar'&&args.length===2){const ids=args.map(v=>{const match=snow.exec(v);return match?.[1]??match?.[2];});if(!ids[0]||!ids[1])throw new RuleError('Use .boasvindas configurar #boas-vindas #rules.');await channels(g,ids[0],ids[1],blocked);store.configure(g.id,ids[0],ids[1]);await reply('✅ Boas-vindas configuradas. Canal: <#'+ids[0]+'> • Regras: <#'+ids[1]+'>.'+(!welcomeIntentEnabled()?' Evento de entrada desativado na hospedagem.':''));return true;}
  const cfg=store.get(g.id);
  if(action==='status'&&!args.length){await reply(cfg?(cfg.enabled?'🟢 Ativado':'🔴 Desativado')+' • <#'+cfg.channel+'> • Regras: <#'+cfg.rules+'>':'Nenhum canal configurado.');return true;}
  if(!cfg)throw new RuleError('Use .boasvindas configurar #boas-vindas #rules.');
  if(action==='desativar'&&!args.length){store.toggle(g.id,false);await reply('Boas-vindas desativadas.');return true;}
  if(action==='ativar'&&!args.length){await channels(g,cfg.channel,cfg.rules,blocked);store.toggle(g.id,true);await reply('Boas-vindas ativadas.');return true;}
  if(action==='teste'&&args.length<=1){const id=args[0]?/^(?:<@!?(\d{17,20})>|(\d{17,20}))$/.exec(args[0]):null;if(args.length&&!id)throw new RuleError('Mencione um membro válido.');const member=await g.members.fetch(id?.[1]??id?.[2]??m.author.id);const dest=await channels(g,cfg.channel,cfg.rules,blocked);await dest.send({...containerPayload([viewFor(member,cfg.rules)]),allowedMentions:noMentions});return true;}
  throw new RuleError('Use .boasvindas configurar #canal #rules, ativar, desativar, teste @membro ou status.');
 }catch(e){if(m.channel.isSendable())await m.channel.send({content:e instanceof RuleError?e.message:'Não foi possível configurar as boas-vindas.',allowedMentions:noMentions}).catch(()=>{});}
 return true;
}
function viewFor(m:GuildMember,r:string){return welcomeView({id:m.id,name:m.displayName,avatar:m.displayAvatarURL({size:128}),count:m.guild.memberCount},r);}
export function attachWelcome(client:Client,store:WelcomeStore,blocked:(g:string,c:string)=>boolean){
 const seen=new Map<string,number>();
 client.on(Events.GuildMemberAdd,async m=>{
  if(m.user.bot||!welcomeIntentEnabled())return;
  const cfg=store.get(m.guild.id);if(!cfg?.enabled)return;
  const key=m.guild.id+':'+m.id+':'+(m.joinedTimestamp??0),now=Date.now();
  for(const [k,t] of seen)if(t<now)seen.delete(k);
  if(seen.has(key)||seen.size>=10000)return;seen.set(key,now+600000);
  try{const dest=await channels(m.guild,cfg.channel,cfg.rules,blocked);const current=store.get(m.guild.id);if(!current?.enabled||current.channel!==cfg.channel||current.rules!==cfg.rules)return;
   const nonce=createHash('sha256').update('welcome:'+key).digest('hex').slice(0,24);
   await dest.send({...containerPayload([viewFor(m,cfg.rules)]),allowedMentions:{parse:[],users:[m.id]},nonce,enforceNonce:true});
  }catch{seen.delete(key);console.warn('Nyvox: não foi possível enviar boas-vindas.');}
 });
}
