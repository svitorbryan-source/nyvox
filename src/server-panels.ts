import {ComponentType} from 'discord.js';
import {containerPayload,embedContainer} from './container-view.ts';
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelType,ContainerBuilder,MediaGalleryBuilder,MediaGalleryItemBuilder,MessageFlags,ModalBuilder,TextInputBuilder,TextInputStyle,PermissionFlagsBits as P,escapeMarkdown} from 'discord.js';
import type {Client,Message,ButtonInteraction,ModalSubmitInteraction,Guild,TextChannel,GuildMember,Role} from 'discord.js';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {EmbedBuilder} from 'discord.js';
import {panelText,panelSeparator,staffPanelNotice} from './panel-style.ts';
import {requireNyvoxOwner} from './owners.ts';
import {removeInvocation} from './command-cleanup.ts';
import {authorizeAction} from './moderation.ts';
import {privateDestination} from './staff-logs.ts';
import {RuleError} from './economy.ts';
import {embed} from './views.ts';
const noMentions={parse:[] as []};
const prefix='nyvox:recruit:';
const snow=/^\d{17,20}$/;
const maxGif=25*1024*1024;
export const RULES=[
 ['Canais de texto',[
  'Sem spam, flood, GIFs maliciosos ou menções excessivas, incluindo everyone e here.',
  'Não divulgue outros servidores, nem realize vendas, trocas ou negociações, inclusive no privado.',
  'Utilize cada canal para sua finalidade.'
 ]],
 ['Canais de voz',[
  'Respeite os demais: evite gritos, ruídos excessivos e interrupções intencionais.',
  'Não utilize bots ou transmissões para incomodar outras pessoas.'
 ]],
 ['Conteúdo e segurança',[
  'Não envie conteúdo sexual, sensível, ofensivo ou malicioso, mesmo em tom de brincadeira.',
  'É proibido incentivar violência, crimes, automutilação, suicídio ou o consumo e comércio de drogas ilícitas.',
  'Não compartilhe nem solicite dados pessoais, fotos privadas, documentos ou senhas.'
 ]],
 ['Perfis e comportamento',[
  'Mantenha nomes, fotos, banners, tags e status adequados para todas as idades.',
  'Não pratique discriminação, ameaças, ofensas, humilhações ou provocações.',
  'Respeite todos os membros e a equipe, inclusive ao questionar decisões.'
 ]],
 ['Punições e moderação',[
  'Burlar punições com contas alternativas resultará em banimento permanente das contas envolvidas, sem apelação.',
  'A moderação pode agir em situações não previstas nas regras, com imparcialidade.',
  'Mudanças nas regras serão comunicadas. Utilize o bom senso nos chats e calls.'
 ]]
] as const;
const ruleIcons=['💬','🎙️','🛡️','👤','⚖️'] as const;
export function isRulesGif(data:Buffer){return data.length>=13&&data.length<=maxGif&&['GIF87a','GIF89a'].includes(data.subarray(0,6).toString('ascii'));}
export function rulesPanel(media?:Buffer|StaffMedia[]){
 const container=new ContainerBuilder().setAccentColor(0xb91c1c);
 const files:StaffMedia[]=Array.isArray(media)?media:media&&isRulesGif(media)?[{name:'regras-veroxa.gif',attachment:media}]:[];
 if(files.length)container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(...files.map((file,i)=>new MediaGalleryItemBuilder().setURL('attachment://'+file.name).setDescription('Imagem '+(i+1)+' das regras'))));
 container.addTextDisplayComponents(panelText('## 🎄 📋・Regras do servidor\n> **Bem-vindo à Vexora!** Para manter nossa comunidade segura, organizada e acolhedora, siga as regras abaixo.')).addSeparatorComponents(panelSeparator());
 for(const [i,[title,items]] of RULES.entries())container.addTextDisplayComponents(panelText('**'+ruleIcons[i]+'・'+title+'**\n'+items.map(item=>'> • '+item).join('\n')));
 container.addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('**🎁・Observações finais**\n> Ao permanecer na comunidade, respeite as regras e as orientações da equipe.\n\n-# O desconhecimento das regras não isenta ninguém de punições.'));
 return {components:[container],files,flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
export const STAFF_RULES=[
 ['Conduta',[
  ['🔴','Respeite todos os membros, sem discriminação.'],
  ['🔴','Não abuse das permissões nem use o cargo para benefício próprio.'],
  ['🔴','Mantenha a imparcialidade. Não favoreça amigos.']
 ]],
 ['Moderação',[
  ['🔴','Não aplique punições sem motivo ou provas.'],
  ['🔴','Consulte um superior em casos graves.'],
  ['🔴','Delegue casos que envolvam amigos próximos.'],
  ['🟡','Registre as punições nos canais de logs.']
 ]],
 ['Segurança e organização',[
  ['🔴','Não divulgue informações internas ou dados dos membros.'],
  ['🔴','Não compartilhe senhas, contas ou acessos administrativos.'],
  ['🟡','Use as ferramentas da staff apenas quando necessário.'],
  ['🟡','Mantenha-se ativo e avise sobre ausências prolongadas.']
 ]],
 ['Comunicação',[
  ['🔴','Trate os membros com educação, mesmo em conflitos.'],
  ['🟡','Evite discussões pessoais em público.'],
  ['🟡','Não exponha conflitos internos da equipe.'],
  ['🟢','Incentive a boa convivência e dê o exemplo.']
 ]]
] as const;
type StaffMedia={name:string;attachment:Buffer};
const staffMediaLimit=4,staffMediaTotal=100*1024*1024;
export function staffImageFormat(data:Buffer){
 if(data.length>maxGif)return;
 if(isRulesGif(data))return 'gif';
 if(data.length>=24&&data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&data.subarray(12,16).toString('ascii')==='IHDR')return 'png';
 if(data.length>=4&&data[0]===255&&data[1]===216&&data[2]===255&&data[data.length-2]===255&&data[data.length-1]===217)return 'jpg';
 if(data.length>=20&&data.subarray(0,4).toString('ascii')==='RIFF'&&data.subarray(8,12).toString('ascii')==='WEBP'&&['VP8 ','VP8L','VP8X'].includes(data.subarray(12,16).toString('ascii')))return 'webp';
}
export function staffMediaFile(data:Buffer,original:string,index:number):StaffMedia{
 const ext=/\.(gif|png|jpe?g|webp)$/i.exec(original)?.[1].toLowerCase().replace('jpeg','jpg');
 const format=staffImageFormat(data);
 if(!format||format!==ext)throw new RuleError('Anexe um GIF, PNG, JPG ou WEBP válido de até 25 MB.');
 return {name:'staff-regras-'+(index+1)+'.'+format,attachment:data};
}
async function attachedStaffMedia(m:Message<true>){
 const attachments=[...m.attachments.values()].filter(a=>/\.(gif|png|jpe?g|webp)$/i.test(a.name??''));
 if(attachments.length>staffMediaLimit||attachments.reduce((sum,a)=>sum+a.size,0)>staffMediaTotal)throw new RuleError('Anexe até 4 imagens, 25 MB por arquivo e 100 MB no total.');
 const files:StaffMedia[]=[];let total=0;
 for(const [index,a] of attachments.entries()){
 const url=new URL(a.url);
 if(a.size>maxGif||!/\.(gif|png|jpe?g|webp)$/i.test(a.name)||url.protocol!=='https:'||!['cdn.discordapp.com','media.discordapp.net'].includes(url.hostname)||url.username||url.password||url.port)throw new RuleError('Anexe GIF, PNG, JPG ou WEBP de até 25 MB pelo Discord.');
 const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok||!response.body)throw new RuleError('Não consegui baixar uma imagem. Envie novamente.');
 const reader=response.body.getReader(),parts:Buffer[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;total+=value.byteLength;if(size>maxGif||total>staffMediaTotal){await reader.cancel();throw new RuleError('Limite de tamanho das imagens excedido.');}parts.push(Buffer.from(value));}}finally{reader.releaseLock();}
 files.push(staffMediaFile(Buffer.concat(parts),a.name,index));
 }
 return files;
}
export function staffRulesPanel(files:StaffMedia[]=[]){
 const container=new ContainerBuilder();
 if(files.length)container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(...files.map((file,i)=>new MediaGalleryItemBuilder().setURL('attachment://'+file.name).setDescription('Imagem '+(i+1)+' das regras da staff'))));
 container.addTextDisplayComponents(panelText('# 🎄 CÓDIGO DE CONDUTA | VEXORA™\n❄️ Regras internas da equipe.\n\n-# 🔴 Alta • 🟡 Média • 🟢 Baixa')).addSeparatorComponents(panelSeparator());
 for(const [title,items] of STAFF_RULES)container.addTextDisplayComponents(panelText('**'+title+'**\n'+items.map(([level,rule])=>level+' '+rule).join('\n')));
 container.addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('-# O descumprimento das regras poderá resultar em advertência, rebaixamento ou remoção da equipe, conforme a gravidade.'));
 return {components:[container],files,flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
async function attachedVideos(m:Message<true>){
 const videos=[...m.attachments.values()].filter(a=>/\.(mp4|webm)$/i.test(a.name??''));
 if(videos.length>2||videos.some(a=>a.size>25*1024*1024))throw new RuleError('Anexe até 2 vídeos MP4 ou WEBM, com no máximo 25 MB cada.');
 const files:{name:string;attachment:Buffer}[]=[];
 for(const a of videos){
  const url=new URL(a.url);
  if(url.protocol!=='https:'||!['cdn.discordapp.com','media.discordapp.net'].includes(url.hostname)||url.username||url.password||url.port)throw new RuleError('Os vídeos precisam ser anexados diretamente ao Discord.');
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok||!response.body)throw new RuleError('Não consegui baixar um vídeo. Envie novamente.');
  const reader=response.body.getReader(),parts:Buffer[]=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>25*1024*1024){await reader.cancel();throw new RuleError('Cada vídeo deve ter no máximo 25 MB.');}parts.push(Buffer.from(value));}}finally{reader.releaseLock();}
  const data=Buffer.concat(parts),mp4=data.length>=12&&data.subarray(4,8).toString('ascii')==='ftyp',webm=data.length>=4&&data.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]));
  const ext=/\.([^.]+)$/.exec(a.name??'')?.[1].toLowerCase();
  if((ext==='mp4'&&!mp4)||(ext==='webm'&&!webm))throw new RuleError('O conteúdo do vídeo não corresponde à extensão MP4 ou WEBM.');
  files.push({name:'nyvox-video-'+(files.length+1)+'.'+ext,attachment:data});
 }
 return files;
}
async function attachedGif(m:Message<true>,kind:'rules'|'recruitment'='rules'){
 const attachments=[...m.attachments.values()];
 if(!attachments.length)return undefined;
 if(attachments.length!==1)throw new RuleError('Anexe somente um GIF de até 25 MB.');
 const a=attachments[0],url=new URL(a.url);
 if(a.size>maxGif||!a.name.toLowerCase().endsWith('.gif')||url.protocol!=='https:'||!['cdn.discordapp.com','media.discordapp.net'].includes(url.hostname)||url.username||url.password||url.port)throw new RuleError('Anexe somente um GIF de até 25 MB pelo Discord.');
 const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok||!response.body)throw new RuleError('Não consegui baixar o GIF. Envie novamente.');
 const reader=response.body.getReader(),parts:Buffer[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxGif){await reader.cancel();throw new RuleError('O GIF excede 25 MB.');}parts.push(Buffer.from(value));}}finally{reader.releaseLock();}
 const gif=Buffer.concat(parts);if(!isRulesGif(gif))throw new RuleError('O arquivo não é um GIF válido.');return gif;
}
type RecruitmentConfig={guild:string;channel:string;message:string;destination:string;enabled:number};
type Application={id:string;guild:string;channel:string;message:string;candidate:string;status:'pending'|'approved'|'rejected';reviewer:string;reason:string};
export class RecruitmentStore{
 private db:DatabaseSync;
 constructor(path:string){this.db=new DatabaseSync(path);this.db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS nyvox_recruitment(guild TEXT PRIMARY KEY,channel TEXT NOT NULL,message TEXT NOT NULL,destination TEXT NOT NULL,enabled INTEGER NOT NULL CHECK(enabled IN (0,1))); CREATE TABLE IF NOT EXISTS nyvox_recruit_apps(id TEXT PRIMARY KEY,guild TEXT NOT NULL,channel TEXT NOT NULL,message TEXT NOT NULL,candidate TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')),reviewer TEXT NOT NULL DEFAULT '',reason TEXT NOT NULL DEFAULT ''); CREATE UNIQUE INDEX IF NOT EXISTS nyvox_recruit_pending ON nyvox_recruit_apps(guild,candidate) WHERE status='pending'; CREATE TABLE IF NOT EXISTS nyvox_recruit_banner(guild TEXT PRIMARY KEY,gif BLOB NOT NULL); CREATE TABLE IF NOT EXISTS nyvox_recruit_panel_aliases(guild TEXT NOT NULL,channel TEXT NOT NULL,message TEXT NOT NULL,destination TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(guild,message));");}
 close(){this.db.close();}
 banner(guild:string){const row=this.db.prepare('SELECT gif FROM nyvox_recruit_banner WHERE guild=?').get(guild) as {gif:Uint8Array}|undefined;return row?Buffer.from(row.gif):undefined;}
 saveBanner(guild:string,gif:Buffer){if(!staffImageFormat(gif))throw new RuleError('Imagem inválida.');this.db.prepare('INSERT INTO nyvox_recruit_banner VALUES (?,?) ON CONFLICT(guild) DO UPDATE SET gif=excluded.gif').run(guild,gif);}
 get(guild:string){return this.db.prepare('SELECT * FROM nyvox_recruitment WHERE guild=?').get(guild) as RecruitmentConfig|undefined;}
 configure(guild:string,channel:string,message:string,destination:string,enabled=true){this.db.prepare('INSERT INTO nyvox_recruitment VALUES (?,?,?,?,?) ON CONFLICT(guild) DO UPDATE SET channel=excluded.channel,message=excluded.message,destination=excluded.destination,enabled=excluded.enabled').run(guild,channel,message,destination,Number(enabled));}
 rotatePanel(guild:string,channel:string,message:string,destination:string,enabled=true,now=Date.now()){const old=this.get(guild);if(old&&old.channel===channel&&old.message!==message)this.db.prepare('INSERT OR REPLACE INTO nyvox_recruit_panel_aliases VALUES(?,?,?,?,?)').run(guild,old.channel,old.message,old.destination,now+15*60_000);this.db.prepare('DELETE FROM nyvox_recruit_panel_aliases WHERE expires<=?').run(now);this.configure(guild,channel,message,destination,enabled);}
 panelMessageValid(guild:string,channel:string,message:string,destination:string,now=Date.now()){const current=this.get(guild);if(current&&current.channel===channel&&current.message===message&&current.destination===destination)return true;return Boolean(this.db.prepare('SELECT 1 FROM nyvox_recruit_panel_aliases WHERE guild=? AND channel=? AND message=? AND destination=? AND expires>?').get(guild,channel,message,destination,now));}
 toggle(guild:string,enabled:boolean){if(!this.db.prepare('UPDATE nyvox_recruitment SET enabled=? WHERE guild=?').run(Number(enabled),guild).changes)throw new RuleError('Publique primeiro o painel com .painel vagas #canal-privado.');}
 requireOpen(guild:string,channel:string,message:string,destination:string){const c=this.get(guild);if(!c||!this.panelMessageValid(guild,channel,message,destination)||c.destination!==destination)throw new RuleError('Painel de vagas desatualizado.');if(!c.enabled)throw new RuleError('As vagas estão fechadas no momento.');return c;}
 pending(guild:string,candidate:string){return this.db.prepare("SELECT 1 FROM nyvox_recruit_apps WHERE guild=? AND candidate=? AND status='pending'").get(guild,candidate);}
 add(id:string,guild:string,channel:string,message:string,candidate:string){this.db.prepare("INSERT INTO nyvox_recruit_apps(id,guild,channel,message,candidate,status) VALUES (?,?,?,?,?,'pending')").run(id,guild,channel,message,candidate);}
 application(guild:string,id:string){return this.db.prepare('SELECT * FROM nyvox_recruit_apps WHERE guild=? AND id=?').get(guild,id) as Application|undefined;}
 reviewTarget(guild:string,id:string,channel:string,message:string,reviewer:string){const a=this.application(guild,id);if(!a||a.channel!==channel||a.message!==message||a.status!=='pending')throw new RuleError('Candidatura indisponível ou já analisada.');if(a.candidate===reviewer)throw new RuleError('Você não pode analisar sua própria candidatura.');return a;}
 decide(guild:string,id:string,channel:string,message:string,reviewer:string,approved:boolean,reason=''){this.reviewTarget(guild,id,channel,message,reviewer);reason=reason.trim();if(!approved&&(!reason||reason.length>500))throw new RuleError('Informe um motivo de até 500 caracteres.');if(!this.db.prepare("UPDATE nyvox_recruit_apps SET status=?,reviewer=?,reason=? WHERE guild=? AND id=? AND status='pending'").run(approved?'approved':'rejected',reviewer,approved?'':reason,guild,id).changes)throw new RuleError('Candidatura já analisada.');return this.application(guild,id)!;}
}
export async function refreshRecruitmentPanels(client:Client,store:RecruitmentStore,blocked:(guild:string,channel:string)=>boolean){
 if(!client.isReady())return 0;
 let refreshed=0;
 for(const guild of client.guilds.cache.values()){
  const cfg=store.get(guild.id);
  if(!cfg||blocked(guild.id,cfg.channel))continue;
  try{
   const channel=await guild.channels.fetch(cfg.channel,{force:true});
   if(channel?.type!==ChannelType.GuildText||channel.guildId!==guild.id)continue;
   const me=guild.members.me??await guild.members.fetchMe();
   const permissions=channel.permissionsFor(me);
   if(!permissions?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory]))continue;
   const gif=store.banner(guild.id);
   if(gif&&!permissions.has(P.AttachFiles))continue;
   const destination=await destinationFor(guild,cfg.destination,blocked).catch(()=>null);
   if(!destination)continue;
   const old=await channel.messages.fetch(cfg.message).catch(error=>{
    if(error&&typeof error==='object'&&'code' in error&&Number(error.code)===10008)return null;
    throw error;
   });
   if(old&&old.author.id!==client.user?.id)continue;
   const payload={...recruitmentPanel(cfg.destination,Boolean(cfg.enabled),gif),allowedMentions:noMentions};
   const posted=old?await old.edit({...payload,attachments:[]}):await channel.send(payload);
   store.rotatePanel(guild.id,channel.id,posted.id,cfg.destination,Boolean(cfg.enabled));
   refreshed++;
   console.log('[Auto-Recovery] Painel de vagas atualizado: '+guild.id);
  }catch(error){
   console.warn('[Auto-Recovery] Painel de vagas '+guild.id+' indisponível: '+(error instanceof Error?error.name:'falha'));
  }
 }
 return refreshed;
}
export function recruitmentPanel(destination:string,_enabled=true,gif?:Buffer){
 const c=new ContainerBuilder().setAccentColor(0xb91c1c);
 const format=gif?staffImageFormat(gif):undefined;
 const file=format?{name:'recrutamento-vexora.'+format,attachment:gif!}:undefined;
 const files=file?[file]:[];
 if(file)c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://'+file.name).setDescription('Imagem do recrutamento')));
 c.addTextDisplayComponents(panelText('# 🎄 RECRUTAMENTO | VEXORA™\n**🎁 Deseja fazer parte da nossa equipe como Helper?**')).addSeparatorComponents(panelSeparator())
 .addTextDisplayComponents(panelText('### ❄️ Requisitos Básicos:\n• Ter no mínimo 15 anos.\n• Ter maturidade e ser ativo no servidor.\n• Conhecer as regras e ter vontade de aprender.\n• Ter disponibilidade de horário para ajudar a equipe.\n• Não possuir punições graves ativas no servidor.'))
 .addSeparatorComponents(panelSeparator())
 .addTextDisplayComponents(panelText('**🎅 Clique no botão abaixo para fazer sua candidatura.**\n-# 🎄 Edição de Natal • Nyvox'))
 .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(prefix+'open:'+destination).setLabel('🎁 Fazer candidatura').setEmoji('📋').setStyle(ButtonStyle.Primary)));
 return {components:[c],files,flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
export const HELPER_QUESTIONS=[
 {id:'idade',label:'Quantos anos você tem?',max:8},
 {id:'experiencia',label:'Já fez parte de alguma staff? Qual cargo?',max:400},
 {id:'motivo',label:'Por que deseja fazer parte da equipe?',max:500},
 {id:'disponibilidade',label:'Quanto tempo tem disponível por dia?',max:180},
 {id:'qualidades',label:'Quais são suas qualidades e defeitos?',max:400},
 {id:'equipe',label:'Como você trabalha em equipe?',max:400},
 {id:'escolha',label:'Por que deveríamos escolher você?',max:500}
] as const;
function helperField(q:typeof HELPER_QUESTIONS[number]){
 return new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId(q.id).setLabel(q.label).setStyle(q.id==='idade'?TextInputStyle.Short:TextInputStyle.Paragraph).setRequired(true).setMinLength(2).setMaxLength(q.max));
}
export function recruitmentModal(destination:string,panel:string){
 return new ModalBuilder().setCustomId(prefix+'helper1:'+destination+':'+panel).setTitle('Candidatura Helper • 1/2').addComponents(HELPER_QUESTIONS.slice(0,5).map(helperField));
}
export function recruitmentSecondModal(token:string){
 return new ModalBuilder().setCustomId(prefix+'helper2:'+token).setTitle('Candidatura Helper • 2/2').addComponents(HELPER_QUESTIONS.slice(5).map(helperField));
}
type HelperDraft={guild:string;channel:string;destination:string;panel:string;user:string;answers:{name:string;value:string}[];expires:number;message?:string};
const drafts=new Map<string,HelperDraft>();
function pruneDrafts(now=Date.now()){for(const [id,d] of drafts)if(d.expires<=now)drafts.delete(id);}
function helperAnswers(i:ModalSubmitInteraction,part:1|2){
 return (part===1?HELPER_QUESTIONS.slice(0,5):HELPER_QUESTIONS.slice(5)).map(q=>({name:q.label,value:q.id==='idade'?eligibility(i.fields.getTextInputValue(q.id)):clean(i.fields.getTextInputValue(q.id),q.max)}));
}
async function destinationFor(g:Guild,id:string,blocked:(g:string,c:string)=>boolean){
 const c=await g.channels.fetch(id,{force:true}).catch(()=>null);
 if(c?.type!==ChannelType.GuildText||c.guildId!==g.id||blocked(g.id,c.id)||!privateDestination(c))throw new RuleError('O canal de candidaturas precisa ser privado e acessível ao Nyvox.');
 return c;
}
const publishing=new Set<string>();
export function parseServerPanelCommand(content:string){
 const match=/^\.\s*(regras?\s+staff|regras|painel\s+vagas|vagas|abrir\s+vagas|fechar\s+vagas)(?:\s+([\s\S]*))?$/i.exec(content.trim());
 if(!match)return null;
 const name=match[1].toLowerCase().replace(/\s+/g,' ').replace(/^regras staff$/,'regra staff');
 return {command:name==='vagas'?'painel vagas':name,args:(match[2]??'').trim()};
}
export function recruitmentDestination(args:string,saved?:string){
 if(!args)return saved;
 const id=/^<#(\d{17,20})>$/.exec(args)?.[1]??(snow.test(args)?args:undefined);
 if(!id)throw new RuleError('Use .painel vagas ou .painel vagas #canal-privado.');
 return id;
}
async function discoverRecruitmentDestination(g:Guild,source:string,blocked:(g:string,c:string)=>boolean){
 const channels=await g.channels.fetch();
 const names=new Set(['formularios','formulario','candidaturas','candidatura','formulariosdevagas','candidaturasstaff']);
 const matches=[...channels.values()].filter((c):c is TextChannel=>Boolean(c&&c.type===ChannelType.GuildText&&c.id!==source&&!blocked(g.id,c.id)&&names.has(c.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,''))&&privateDestination(c)));
 if(matches.length!==1)throw new RuleError('Indique o canal privado na primeira publicação: .painel vagas #formularios.');
 return matches[0].id;
}
export async function serverPanelCommand(m:Message<true>,blocked:(g:string,c:string)=>boolean,store:RecruitmentStore){
 const parsed=parseServerPanelCommand(m.content);if(!parsed)return false;
 const {command,args}=parsed;
 let locked=false;
 try{
  requireNyvoxOwner(m.author.id);
  const c=m.channel;if(c.type!==ChannelType.GuildText||blocked(m.guildId,c.id))throw new RuleError('Use um canal de texto comum.');
  const me=await m.guild.members.fetchMe();
  if(!c.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.ManageMessages])||!m.deletable)throw new RuleError('Conceda ao Nyvox Ver canal, Enviar mensagens e Gerenciar mensagens.');
  if(command==='regra staff'){
   if(args)throw new RuleError('Use .regra staff sem argumentos, com os GIFs ou fotos anexados à mesma mensagem.');
   const everyone=c.permissionsFor(m.guild.roles.everyone);
   if(!everyone||everyone.has(P.ViewChannel))throw new RuleError('Publique o painel em um canal privado da staff.');
   if(m.attachments.size&&!c.permissionsFor(me)?.has(P.AttachFiles))throw new RuleError('Conceda ao Nyvox Anexar arquivos.');
   const files=await attachedStaffMedia(m),videos=await attachedVideos(m);
   await c.send({...staffRulesPanel(files),nonce:m.id,enforceNonce:true});
   if(videos.length)await c.send({content:'Vídeos complementares das regras da staff:',files:videos,allowedMentions:noMentions});
  }else if(command==='regras'){
   if(args)throw new RuleError('Use .regras sem argumentos e anexe a imagem na mesma mensagem.');
   const files=await attachedStaffMedia(m),videos=await attachedVideos(m);
   if(files.length>1)throw new RuleError('Anexe somente uma imagem ao painel de regras.');
   if((files.length||videos.length)&&!c.permissionsFor(me)?.has(P.AttachFiles))throw new RuleError('Conceda ao Nyvox Anexar arquivos.');
   await c.send({...rulesPanel(files),nonce:m.id,enforceNonce:true});
   if(videos.length)await c.send({content:'Vídeos complementares das regras:',files:videos,allowedMentions:noMentions});
  }else{
   if(publishing.has(m.guildId))throw new RuleError('Já existe uma alteração de vagas em andamento.');
   publishing.add(m.guildId);locked=true;
   if(command==='abrir vagas'||command==='fechar vagas'){
    if(args)throw new RuleError('Use .abrir vagas ou .fechar vagas sem argumentos.');
    const cfg=store.get(m.guildId);if(!cfg)throw new RuleError('Publique primeiro o painel com .painel vagas #canal-privado.');
    const enabled=command==='abrir vagas';
    if(!enabled)store.toggle(m.guildId,false);
    const panel=await m.guild.channels.fetch(cfg.channel,{force:true}).catch(()=>null);
    if(panel?.type!==ChannelType.GuildText||blocked(m.guildId,panel.id))throw new RuleError('Painel indisponível. Publique novamente com .painel vagas #canal-privado.');
    const message=await panel.messages.fetch(cfg.message).catch(()=>null);
    if(!message||message.author.id!==me.id)throw new RuleError('Painel não encontrado. Publique novamente com .painel vagas #canal-privado.');
    if(enabled)await destinationFor(m.guild,cfg.destination,blocked);
    const gif=store.banner(m.guildId);
    if(gif&&!panel.permissionsFor(me)?.has(P.AttachFiles))throw new RuleError('Conceda ao Nyvox Anexar arquivos no canal do painel.');
    await message.edit({...recruitmentPanel(cfg.destination,enabled,gif),attachments:[]});
    if(enabled)store.toggle(m.guildId,true);
    await removeInvocation(m);
    await c.send({content:enabled?'🟢 Vagas abertas.':'🔴 Vagas fechadas.',allowedMentions:noMentions});
    return true;
   }
   const cfg=store.get(m.guildId);
   const id=recruitmentDestination(args,cfg?.destination)??await discoverRecruitmentDestination(m.guild,c.id,blocked);
   const dest=await destinationFor(m.guild,id,blocked);
   if(dest.id===c.id)throw new RuleError('O canal de candidaturas deve ser diferente do canal do painel.');
   const enabled=cfg?Boolean(cfg.enabled):true;
   const uploadedFiles=await attachedStaffMedia(m),videos=await attachedVideos(m);
   if(uploadedFiles.length>1)throw new RuleError('Anexe somente uma imagem para o painel de vagas.');
   const uploaded=uploadedFiles[0]?.attachment;
   const gif=uploaded??store.banner(m.guildId);
   if((gif||videos.length)&&!c.permissionsFor(me)?.has(P.AttachFiles))throw new RuleError('Conceda ao Nyvox Anexar arquivos.');
   if(cfg?.channel===c.id){
    const old=await c.messages.fetch(cfg.message).catch(()=>null);
    if(old?.author.id===me.id){await old.edit({...recruitmentPanel(dest.id,enabled,gif),attachments:[]});if(videos.length)await c.send({content:'Vídeos complementares do recrutamento:',files:videos,allowedMentions:noMentions});store.configure(m.guildId,c.id,old.id,dest.id,enabled);if(uploaded)store.saveBanner(m.guildId,uploaded);await removeInvocation(m);return true;}
   }
   const posted=await c.send({...recruitmentPanel(dest.id,enabled,gif),nonce:m.id,enforceNonce:true});
   if(videos.length)await c.send({content:'Vídeos complementares do recrutamento:',files:videos,allowedMentions:noMentions});
   store.configure(m.guildId,c.id,posted.id,dest.id,enabled);if(uploaded)store.saveBanner(m.guildId,uploaded);
   if(cfg){const previous=await m.guild.channels.fetch(cfg.channel).catch(()=>null);if(previous?.type===ChannelType.GuildText){const old=await previous.messages.fetch(cfg.message).catch(()=>null);if(old?.author.id===me.id)await old.edit({...containerPayload([embed('Recrutamento | Vexora','Este painel foi substituído. Utilize o painel atual de vagas.')]),attachments:[]}).catch(()=>{});}}
  }
  const removed=await removeInvocation(m);
  if(command==='regra staff'&&!removed)await m.author.send(staffPanelNotice('Regras da staff','Painel publicado, mas não consegui apagar o comando.')).catch(()=>{});
 }catch(e){
  const message=e instanceof RuleError?e.message:'Não foi possível publicar o painel.';
  if(command==='regra staff'){
   const sent=await m.author.send(staffPanelNotice('Não foi possível publicar',message)).catch(()=>null);
   if(!sent&&m.channel.isSendable())await m.channel.send(staffPanelNotice('Não foi possível publicar',message)).catch(()=>{});
  }else if(m.channel.isSendable())await m.channel.send({content:message,allowedMentions:noMentions}).catch(()=>{});
 }finally{if(locked)publishing.delete(m.guildId);}
 return true;
}
const active=new Set<string>(),recent=new Map<string,number>();
function clean(v:string,max:number){v=v.trim();if(v.length<2||v.length>max)throw new RuleError('Preencha todos os campos corretamente.');if(/\b(?:mfa\.[\w-]{20,}|sk-[\w-]{20,}|gsk_[\w-]{20,}|[\w-]{24,}\.[\w-]{6,}\.[\w-]{20,})\b/i.test(v))throw new RuleError('Não inclua credenciais.');return escapeMarkdown(v).replace(/@/g,'@\u200b');}
export function reviewButtons(id:string,disabled=false){
 return new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(prefix+'approve:'+id).setLabel('Aprovar').setEmoji('✅').setStyle(ButtonStyle.Success).setDisabled(disabled),new ButtonBuilder().setCustomId(prefix+'reject:'+id).setLabel('Recusar').setEmoji('❌').setStyle(ButtonStyle.Danger).setDisabled(disabled));
}
export function rejectionModal(id:string,reviewer:string){
 return new ModalBuilder().setCustomId(prefix+'reason:'+id+':'+reviewer).setTitle('Recusar candidatura').addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('motivo').setLabel('Motivo da recusa').setStyle(TextInputStyle.Paragraph).setRequired(true).setMinLength(2).setMaxLength(500)));
}
export function eligibility(value:string){const m=/^(\d{1,3})(?:\s*anos)?$/i.exec(value.trim());if(!m||Number(m[1])>120)throw new RuleError('Informe sua idade em anos, por exemplo: 17.');const age=Number(m[1]);if(age<15)throw new RuleError('É necessário ter 15 anos ou mais para se candidatar.');return age+' anos';}
export function findHelperRole(roles:readonly Role[]){
 const matches=roles.filter(r=>r.name.trim().toLowerCase()==='helper');
 if(matches.length!==1)throw new RuleError('Crie um único cargo chamado Helper para aprovar candidaturas automaticamente.');
 const role=matches[0];
 if(role.permissions.any([P.Administrator,P.ManageGuild,P.ManageRoles,P.ManageChannels,P.ManageWebhooks,P.BanMembers,P.KickMembers]))throw new RuleError('O cargo Helper possui permissões administrativas elevadas. Revise o cargo antes de aprovar.');
 return role;
}
export async function grantRecruitmentHelper(guild:Guild,reviewer:GuildMember,candidateId:string,applicationId:string){
 if(!reviewer.permissions.has([P.ManageGuild,P.ManageRoles]))throw new RuleError('Para aprovar e entregar o cargo Helper, você precisa de Gerenciar servidor e Gerenciar cargos.');
 const candidate=await guild.members.fetch({user:candidateId,force:true}).catch(()=>null);
 if(!candidate||candidate.user.bot)throw new RuleError('O candidato não está mais no servidor ou não é elegível.');
 const me=await guild.members.fetchMe({force:true});
 const role=findHelperRole([...(await guild.roles.fetch()).values()]);
 const already=candidate.roles.cache.has(role.id);
 // Reuse the existing role-assignment authorization, including the already-present case.
 authorizeAction('up',reviewer,candidate,me,role,already);
 if(!already){
  try{await candidate.roles.add(role,'Nyvox: candidatura Helper '+applicationId+' aprovada por '+reviewer.id);}
  catch{throw new RuleError('Não foi possível entregar o cargo Helper. Confira Gerenciar cargos e a hierarquia. A candidatura continua pendente.');}
 }
 return role;
}
const reviewing=new Set<string>();
async function reviewInteraction(i:ButtonInteraction|ModalSubmitInteraction,store:RecruitmentStore,blocked:(g:string,c:string)=>boolean){
 const [action,id,reviewer,...rest]=i.customId.slice(prefix.length).split(':');
 if(!i.guild||!snow.test(id)||rest.length)throw new RuleError('Candidatura inválida.');
 if(!i.memberPermissions?.has(P.ManageGuild))throw new RuleError('Somente a equipe com Gerenciar servidor pode analisar candidaturas.');
 const message=i.isButton()?i.message:i.isFromMessage()?i.message:null;
 if(!message||message.author.id!==i.client.user.id||!i.channelId)throw new RuleError('Candidatura inválida.');
 store.reviewTarget(i.guild.id,id,i.channelId,message.id,i.user.id);
 if(i.isButton()&&action==='reject'&&!reviewer){await i.showModal(rejectionModal(id,i.user.id));return;}
 if(!(i.isButton()&&action==='approve'&&!reviewer)&&!(i.isModalSubmit()&&action==='reason'&&reviewer===i.user.id))throw new RuleError('Ação inválida.');
 const approved=action==='approve',reason=approved?'':clean((i as ModalSubmitInteraction).fields.getTextInputValue('motivo'),500);
 const key=i.guild.id+':'+id;if(reviewing.has(key))throw new RuleError('Candidatura em análise.');reviewing.add(key);
 try{
  await i.deferReply({flags:MessageFlags.Ephemeral});
  const dest=await destinationFor(i.guild,i.channelId,blocked);
  const member=await i.guild.members.fetch({user:i.user.id,force:true});
  if(!member.permissions.has(P.ManageGuild)||!dest.permissionsFor(member)?.has(P.ViewChannel))throw new RuleError('Sem permissão para analisar esta candidatura.');
  const v2=message.flags.has(MessageFlags.IsComponentsV2),details=message.components[1],original=message.embeds[0];if(v2?details?.type!==ComponentType.Container:!original)throw new RuleError('Registro de candidatura indisponível.');
  const pending=store.reviewTarget(i.guild.id,id,i.channelId,message.id,i.user.id);
  const helper=approved?await grantRecruitmentHelper(i.guild,member,pending.candidate,id):undefined;
  const record=store.decide(i.guild.id,id,i.channelId,message.id,i.user.id,approved,reason);
  const status=embed('📋 Candidatura • Helper',approved?'✅ Candidatura aprovada.':'❌ Candidatura recusada.').addFields({name:approved?'Aprovado por':'Recusado por',value:'<@'+i.user.id+'>'},...(approved&&helper?[{name:'Cargo atribuído',value:'<@&'+helper.id+'>'}]:[{name:'Motivo da recusa',value:reason}]));
  const result=v2&&details?.type===ComponentType.Container
   ?{components:[embedContainer(status),details.toJSON(),reviewButtons(id,true)],allowedMentions:noMentions}
   :{...containerPayload([status,EmbedBuilder.from(original).setTitle('Respostas da candidatura').setDescription('Informações enviadas pelo candidato.')],[reviewButtons(id,true)]),content:null,embeds:[]};
  const edited=await message.edit(result).then(()=>true).catch(()=>false);
  let notified=false;
  try{const candidate=await i.client.users.fetch(record.candidate);await candidate.send({...containerPayload([embed(approved?'✅ Candidatura aprovada':'❌ Candidatura recusada','Sua candidatura para a equipe Vexora foi '+(approved?'aprovada! Você recebeu o cargo Helper. Bem-vindo à equipe! Aguarde as orientações.':'recusada.\n\n**Motivo:** '+reason)).setColor(approved?0x57f287:0xed4245)]),allowedMentions:noMentions});notified=true;}catch{}
  await i.editReply({content:(approved?'✅ Candidatura aprovada. Cargo Helper atribuído.':'Candidatura recusada.')+(notified?' Candidato notificado no privado.':' Não foi possível enviar a DM.')+(edited?'':' Não foi possível atualizar o cartão; a decisão foi salva e não pode ser repetida.'),allowedMentions:noMentions});
 }finally{reviewing.delete(key);}
}
export function recruitmentStartId(destination:string,panel:string,user:string){return prefix+'start:'+destination+':'+panel+':'+user;}
export async function recruitmentInteraction(i:ButtonInteraction|ModalSubmitInteraction,blocked:(g:string,c:string)=>boolean,store:RecruitmentStore){
 if(!i.customId.startsWith(prefix))return false;
 try{
  if(!i.guild||i.user.bot||!i.channelId)throw new RuleError('Use o painel de vagas no servidor.');
  if(/^(approve|reject|reason):/.test(i.customId.slice(prefix.length))){await reviewInteraction(i,store,blocked);return true;}
  pruneDrafts();
  const [action,first,panel,...rest]=i.customId.slice(prefix.length).split(':');
  if(action==='start'){
   if(!i.isButton()||rest.length!==1||rest[0]!==i.user.id||!snow.test(first)||!snow.test(panel)||i.message.author.id!==i.client.user.id||!i.message.flags.has(MessageFlags.Ephemeral))throw new RuleError('Use sua própria candidatura pelo painel.');
   store.requireOpen(i.guild.id,i.channelId,panel,first);
   if(store.pending(i.guild.id,i.user.id))throw new RuleError('Você já tem uma candidatura aguardando análise.');
   await i.showModal(recruitmentModal(first,panel));return true;
  }
  if(rest.length)throw new RuleError('Painel inválido.');
  if(i.isButton()&&action==='open'&&!panel&&snow.test(first)&&i.message.author.id===i.client.user.id){
   store.requireOpen(i.guild.id,i.channelId,i.message.id,first);
   if(store.pending(i.guild.id,i.user.id))throw new RuleError('Você já tem uma candidatura aguardando análise.');
   await i.reply({content:'🟢 As vagas estão abertas! Clique abaixo para preencher sua candidatura.',flags:MessageFlags.Ephemeral,components:[new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(recruitmentStartId(first,i.message.id,i.user.id)).setLabel('Preencher formulário').setEmoji('📋').setStyle(ButtonStyle.Primary))],allowedMentions:noMentions});return true;
  }
  if(i.isModalSubmit()&&['submit','helper'].includes(action))throw new RuleError('O formulário foi atualizado. Abra o painel novamente.');
  if(i.isModalSubmit()&&action==='helper1'){
   if(!snow.test(first)||!snow.test(panel)||!i.isFromMessage()||i.message.author.id!==i.client.user.id)throw new RuleError('Formulário inválido ou desatualizado.');
   const controls=JSON.stringify(i.message.components.map(c=>c.toJSON()));
   const fromPublic=i.message.id===panel&&controls.includes('"custom_id":"'+prefix+'open:'+first+'"');
   const fromPrivate=i.message.flags.has(MessageFlags.Ephemeral)&&controls.includes('"custom_id":"'+recruitmentStartId(first,panel,i.user.id)+'"');
   if(!fromPublic&&!fromPrivate)throw new RuleError('Formulário inválido ou desatualizado.');
   store.requireOpen(i.guild.id,i.channelId,panel,first);
   if(store.pending(i.guild.id,i.user.id))throw new RuleError('Você já tem uma candidatura aguardando análise.');
   const answers=helperAnswers(i,1);
   for(const [token,d] of drafts)if(d.guild===i.guild.id&&d.user===i.user.id)drafts.delete(token);
   if(drafts.size>=500)throw new RuleError('Central ocupada. Tente novamente mais tarde.');
   const token=randomBytes(16).toString('hex'),d:HelperDraft={guild:i.guild.id,channel:i.channelId,destination:first,panel,user:i.user.id,answers,expires:Date.now()+10*60000};
   drafts.set(token,d);
   setTimeout(()=>drafts.delete(token),10*60000).unref();
   try{await i.reply({content:'✅ Primeira etapa concluída! Clique abaixo para responder às duas perguntas finais. Você tem 10 minutos.',flags:MessageFlags.Ephemeral,components:[new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(prefix+'continue:'+token).setLabel('Continuar • 2/2').setStyle(ButtonStyle.Primary))],allowedMentions:noMentions});const reply=await i.fetchReply();d.message=reply.id;}catch(e){drafts.delete(token);throw e;}
   return true;
  }
  if(!['continue','helper2'].includes(action)||panel||! /^[0-9a-f]{32}$/.test(first))throw new RuleError('Formulário inválido ou desatualizado.');
  const d=drafts.get(first),message=i.isButton()?i.message:i.isFromMessage()?i.message:null;
  if(!d||d.expires<=Date.now()||d.guild!==i.guild.id||d.channel!==i.channelId||d.user!==i.user.id||!message||message.author.id!==i.client.user.id||message.id!==d.message)throw new RuleError('Etapa expirada ou inválida. Inicie novamente no painel.');
  store.requireOpen(i.guild.id,i.channelId,d.panel,d.destination);
  if(store.pending(i.guild.id,i.user.id))throw new RuleError('Você já tem uma candidatura aguardando análise.');
  if(i.isButton()&&action==='continue'){await i.showModal(recruitmentSecondModal(first));return true;}
  if(!i.isModalSubmit()||action!=='helper2')throw new RuleError('Formulário inválido.');
  const answers=[...d.answers,...helperAnswers(i,2)];
  const key=i.guild.id+':'+i.user.id,now=Date.now();
  for(const [k,until] of recent)if(until<=now)recent.delete(k);
  if(active.has(key)||(recent.get(key)??0)>now)throw new RuleError('Aguarde antes de enviar outra candidatura.');
  if(active.size>=100||recent.size>=5000)throw new RuleError('Central ocupada. Tente novamente mais tarde.');
  active.add(key);drafts.delete(first);
  try{
   await i.deferUpdate();
   const dest=await destinationFor(i.guild,d.destination,blocked);
   const member=await i.guild.members.fetch({user:i.user.id,force:true});
   const fields=[{name:'Candidato',value:'<@'+i.user.id+'>'},{name:'ID do Discord',value:i.user.id},{name:'Conta criada em',value:'<t:'+Math.floor(i.user.createdTimestamp/1000)+':D>'},{name:'Entrou no servidor em',value:member.joinedTimestamp?'<t:'+Math.floor(member.joinedTimestamp/1000)+':D>':'Não disponível'},...answers];
   store.requireOpen(i.guild.id,i.channelId,d.panel,d.destination);
   const posted=await dest.send({...containerPayload([embed('📋 Nova candidatura • Helper','🟡 Aguardando análise da equipe.'),embed('Respostas da candidatura','Informações enviadas pelo candidato.').setThumbnail(member.displayAvatarURL({size:128})).addFields(fields)],[reviewButtons(i.id)]),allowedMentions:noMentions,nonce:i.id,enforceNonce:true});
   try{store.add(i.id,i.guild.id,dest.id,posted.id,i.user.id);}catch(e){await posted.delete().catch(()=>{});throw e;}
   recent.set(key,now+3600000);
   await i.editReply({content:'💜 Candidatura para Helper enviada! Aguarde a análise da equipe.',components:[],allowedMentions:noMentions});
  }finally{active.delete(key);}
 }catch(e){const content=e instanceof RuleError?e.message:'Não foi possível enviar a candidatura. Tente novamente pelo painel.';if(i.deferred||i.replied)await i.editReply({content,components:[],allowedMentions:noMentions}).catch(()=>{});else await i.reply({content,flags:MessageFlags.Ephemeral,allowedMentions:noMentions}).catch(()=>{});}
 return true;
}
