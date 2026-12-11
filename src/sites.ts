import {DatabaseSync} from 'node:sqlite';
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ContainerBuilder,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import type {Message} from 'discord.js';
import {BIOX_URL} from './biox.ts';
import {panelText,panelSeparator} from './panel-style.ts';
import {authorizePanelPublication} from './owners.ts';
import {RuleError} from './economy.ts';
import {removeInvocation} from './command-cleanup.ts';

type Site='pdtools'|'evolv';
type Config={pdtools:string|null;channel:string|null;message:string|null};
export const PDTOOLS_URL='https://pdtools.vercel.app/';
const names={pdtools:'PDTools',evolv:'Evolv'} as const;
export function siteUrl(value:string){
 if(value.length>500)throw new RuleError('Link muito longo.');
 try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||u.hostname==='localhost'||!u.hostname.includes('.')||/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname))throw Error();return u.href;}catch{throw new RuleError('Informe o endereço HTTPS oficial do PDTools.');}
}
export class SitesStore{
 private db:DatabaseSync;
 constructor(path:string){this.db=new DatabaseSync(path);this.db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS sites_center(guild TEXT PRIMARY KEY,pdtools TEXT,channel TEXT,message TEXT);');}
 get(guild:string):Config{const row=this.db.prepare('SELECT pdtools,channel,message FROM sites_center WHERE guild=?').get(guild) as Config|undefined;return {pdtools:row?.pdtools??PDTOOLS_URL,channel:row?.channel??null,message:row?.message??null};}
 link(guild:string,value:string){const url=siteUrl(value);this.db.prepare('INSERT INTO sites_center(guild,pdtools) VALUES(?,?) ON CONFLICT(guild) DO UPDATE SET pdtools=excluded.pdtools').run(guild,url);}
 panel(guild:string,channel:string,message:string){this.db.prepare('INSERT INTO sites_center(guild,channel,message) VALUES(?,?,?) ON CONFLICT(guild) DO UPDATE SET channel=excluded.channel,message=excluded.message').run(guild,channel,message);}
 close(){this.db.close();}
}
type Command={kind:'panel'}|{kind:'link';url:string}|{kind:'update';site:Site;body:string};
export function parseSites(content:string):Command|null{
 const m=/^\.(sites|pdtools|evolv)(?:\s+([\s\S]*))?$/i.exec(content.trim());if(!m)return null;
 const name=m[1].toLowerCase(),body=m[2]?.trim()??'';
 if(name==='sites'){
  if(!body)return {kind:'panel'};
  const link=/^link\s+pdtools\s+(\S+)$/i.exec(body);
  if(link)return {kind:'link',url:siteUrl(link[1])};
  throw new RuleError('Use .sites ou .sites link pdtools https://endereco-do-site');
 }
 if(!body||body.length>1800)throw new RuleError('Informe o texto da atualização (1 a 1800 caracteres).');
 return {kind:'update',site:name as Site,body};
}
function linkRow(label:string,url:string){return new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(url));}
export function sitesPayload(pdtools:string|null){
 const c=new ContainerBuilder()
 .addTextDisplayComponents(panelText('## Nossos projetos\nAcesse as plataformas disponíveis e acompanhe as novidades.'))
 .addSeparatorComponents(panelSeparator())
 .addTextDisplayComponents(panelText('### BioX\nPersonalize seu perfil e sua identidade digital.\n-# Disponível'))
 .addActionRowComponents(linkRow('Acessar BioX',BIOX_URL))
 .addSeparatorComponents(panelSeparator())
 .addTextDisplayComponents(panelText('### PDTools\n-# Disponível'+(pdtools?'':' • Link ainda não configurado')));
 if(pdtools)c.addActionRowComponents(linkRow('Acessar PDTools',siteUrl(pdtools)));
 c.addSeparatorComponents(panelSeparator())
 .addTextDisplayComponents(panelText('### Evolv\nPlataforma de evolução pessoal.\n-# Em desenvolvimento'))
 .addSeparatorComponents(panelSeparator())
 .addTextDisplayComponents(panelText('-# As atualizações dos projetos serão publicadas neste canal.'));
 return {components:[c],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:{parse:[] as []}};
}
export function siteUpdatePayload(site:Site,body:string,pdtools:string|null){
 if(!body.trim()||body.length>1800)throw new RuleError('Informe o texto da atualização (1 a 1800 caracteres).');
 const c=new ContainerBuilder().addTextDisplayComponents(panelText('## '+names[site]+' — Atualização'+(site==='evolv'?'\n-# Em desenvolvimento':''))).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText(body));
 if(site==='pdtools'&&pdtools)c.addSeparatorComponents(panelSeparator()).addActionRowComponents(linkRow('Acessar PDTools',siteUrl(pdtools)));
 return {components:[c],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:{parse:[] as []}};
}
export function isSitesChannel(name:string){return name.normalize('NFD').replace(/[^\p{L}\p{N}]/gu,'').toLowerCase()==='sites';}
const busy=new Set<string>();
export async function publishSites(m:Message,store:SitesStore,blocked:(guild:string,channel:string)=>boolean){
 if(!/^\.(?:sites|pdtools|evolv)(?:\s|$)/i.test(m.content))return false;
 if(!m.inGuild()||m.author.bot||m.system||m.webhookId)return true;
 const notify=async(content:string)=>{await m.author.send({content,allowedMentions:{parse:[]}}).catch(()=>{});};
 try{
  authorizePanelPublication(m.author.id,m.member?.permissions.has(P.ManageGuild)??false);
  const home=process.env.VEXORA_GUILD_ID?.trim()||process.env.DISCORD_GUILD_ID?.trim();
  if(home&&home!==m.guildId)throw new RuleError('Use apenas no servidor oficial configurado.');
  const ch=m.channel;
  if(!ch.isSendable()||ch.isThread()||!('name' in ch)||!isSitesChannel(ch.name)||blocked(m.guildId,m.channelId))throw new RuleError('Use no canal público #sites.');
  const permissions=ch.permissionsFor(m.client.user.id);
  if(!permissions?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory,P.ManageMessages])||!m.deletable)throw new RuleError('Conceda ao Nyvox acesso, envio, histórico e Gerenciar mensagens no canal #sites.');
  const command=parseSites(m.content);if(!command)return false;
  if(busy.has(m.guildId))throw new RuleError('Já existe uma publicação em andamento.');
  busy.add(m.guildId);
  try{
   const previous=store.get(m.guildId);
   if(command.kind==='link')store.link(m.guildId,command.url);
   const config=store.get(m.guildId);
   if(command.kind==='update'){
    await ch.send({...siteUpdatePayload(command.site,command.body,config.pdtools),nonce:m.id,enforceNonce:true});
   }else{
    let panel:Message|undefined;
    if(previous.channel===ch.id&&previous.message){
     try{panel=await ch.messages.fetch(previous.message);}catch(e){if(!(e&&typeof e==='object'&&'code' in e&&e.code===10008))throw e;}
     if(panel&&(panel.author.id!==m.client.user.id||!panel.flags.has(MessageFlags.IsComponentsV2)))throw new RuleError('Painel salvo inválido; não foi alterado.');
    }
    if(panel)panel=await panel.edit(sitesPayload(config.pdtools));
    else panel=await ch.send({...sitesPayload(config.pdtools),nonce:m.id,enforceNonce:true});
    store.panel(m.guildId,ch.id,panel.id);
    if(!panel.pinned){try{await panel.pin();}catch{await notify('Painel publicado. Não consegui fixá-lo; fixe manualmente no #sites.');}}
   }
   if(!await removeInvocation(m))await notify('Publicado, mas não consegui apagar o comando. Apague apenas a mensagem original do comando.');
  }finally{busy.delete(m.guildId);}
 }catch(e){await notify(e instanceof RuleError?e.message:'Não foi possível concluir a publicação. Confira o canal antes de tentar novamente.');if(m.deletable)await removeInvocation(m);}
 return true;
}
