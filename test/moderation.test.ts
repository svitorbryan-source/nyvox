import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PermissionFlagsBits as P,PermissionsBitField} from 'discord.js';
import type {GuildMember,Message,Role,ButtonInteraction} from 'discord.js';
import {ModerationStore,quickPunishmentCommand,banConfirmation,banInteraction,parseModeration,parseMuteDuration,resolveRole,authorizeAction,moderationCommand,moderationNotice,moderationError,moderationStatus} from '../src/moderation.ts';
import {StaffLogs,StaffLogStore,resolveLogRoles} from '../src/staff-logs.ts';
import {isKnownPrefixCommand} from '../src/command-cleanup.ts';
const g='111111111111111111',owner='222222222222222222',actorId='333333333333333333',targetId='444444444444444444',bot='555555555555555555',roleId='666666666666666666',other='777777777777777777';
function role(id:string,name:string,position:number,bits:bigint=0n){return {id,name,position,managed:false,editable:true,permissions:new PermissionsBitField(bits),comparePositionTo:(r:{position:number})=>position-r.position};}
function member(id:string,position:number,bits:bigint,opts:{kick?:()=>Promise<unknown>;ban?:()=>Promise<unknown>;add?:()=>Promise<unknown>;timeout?:(ms:number|null)=>Promise<unknown>}={}){
 return {id,guild:{id:g,ownerId:owner},user:{bot:false},displayAvatarURL:()=> 'https://cdn.discordapp.com/embed/avatars/0.png',permissions:new PermissionsBitField(bits),roles:{highest:role(id,'highest',position),cache:new Map(),add:opts.add??(async()=>{})},manageable:true,bannable:true,kickable:true,moderatable:true,communicationDisabledUntilTimestamp:Date.now()+600000,timeout:opts.timeout??(async()=>{}),kick:opts.kick??(async()=>{}),ban:opts.ban??(async()=>{})} as unknown as GuildMember;
}
test('moderation recognizes commands, target mentions and IDs, exact role names and log role lists',()=>{
 for(const k of ['up','ban','kick','warn','fakeban','mute','unmute','logs','log'])assert(isKnownPrefixCommand('.'+k));
 assert.deepEqual(parseModeration('.up <@!'+targetId+'> Equipe de Suporte'),{action:'up',target:targetId,rest:'Equipe de Suporte'});
 assert.deepEqual(parseModeration('.ban '+targetId+' Spam'),{action:'ban',target:targetId,rest:'Spam'});assert.equal(parseModeration('.ping'),null);assert.throws(()=>parseModeration('.up @everyone'));assert.throws(()=>parseModeration('.up '+targetId));
 const roles=[role(roleId,'Equipe de Suporte',1),role(other,'Staff',2)] as unknown as Role[];
 for(const raw of [roleId,'<@&'+roleId+'>','equipe de suporte'])assert.equal(resolveRole(raw,roles).id,roleId);
 assert.throws(()=>resolveRole('Staff',[...roles,role(bot,'Staff',1) as unknown as Role]));
 assert.deepEqual(resolveLogRoles('<@&'+roleId+'> <@&'+other+'>',roles),[roleId,other]);
 assert.deepEqual(resolveLogRoles('Equipe de Suporte, '+other,roles),[roleId,other]);assert.throws(()=>resolveLogRoles('desconhecido',roles));
});
test('moderation enforces actor and bot hierarchy, protects owners and restricts privileged role assignment',()=>{
 const all=P.ManageRoles|P.BanMembers|P.KickMembers|P.ModerateMembers;
 const a=member(actorId,10,all),t=member(targetId,2,0n),me=member(bot,20,all);
 const r=role(roleId,'Membro',3) as unknown as Role;
 authorizeAction('up',a,t,me,r);authorizeAction('ban',a,t,me);
 assert.throws(()=>authorizeAction('ban',member(actorId,10,0n),t,me));
 assert.throws(()=>authorizeAction('kick',a,member(targetId,11,0n),me));
 assert.throws(()=>authorizeAction('warn',a,member(owner,1,0n),me));
 assert.throws(()=>authorizeAction('up',a,t,me,role(roleId,'Admin',3,P.Administrator) as unknown as Role));
 assert.throws(()=>authorizeAction('up',a,t,me,role(roleId,'Staff',3,P.ManageRoles) as unknown as Role));
 const admin=member(actorId,10,P.Administrator);
 authorizeAction('up',admin,t,me,role(roleId,'Admin',3,P.Administrator) as unknown as Role);
 authorizeAction('up',admin,t,me,role(roleId,'Staff',3,P.ManageRoles) as unknown as Role);
 assert.throws(()=>authorizeAction('up',admin,t,me,role(roleId,'Admin superior',10,P.Administrator) as unknown as Role));
 assert.throws(()=>authorizeAction('up',admin,member(targetId,11,0n),me,role(roleId,'Admin',3,P.Administrator) as unknown as Role));
 assert.throws(()=>authorizeAction('up',admin,t,member(bot,2,all),role(roleId,'Admin',3,P.Administrator) as unknown as Role));
 assert.throws(()=>authorizeAction('up',admin,t,me,{...role(roleId,'Gerenciado',3,P.Administrator),managed:true} as unknown as Role));
 assert.throws(()=>authorizeAction('up',a,t,me,role(roleId,'Acima',11) as unknown as Role));
 assert.throws(()=>authorizeAction('up',a,t,me,role(g,'everyone',0) as unknown as Role));
});
test('case storage and warnings count only successful warnings within the server',()=>{
 const s=new ModerationStore(':memory:');try{
 const a=s.create(g,actorId,targetId,'warn','Teste');s.finish(g,a,true);s.finish(g,a,false);assert.equal(s.warnings(g,targetId),1);assert.equal(s.get(g,a)?.status,'success');
 const b=s.create(g,actorId,targetId,'warn','Falha');s.finish(g,b,false);assert.equal(s.warnings(g,targetId),1);assert.equal(s.warnings(other,targetId),0);assert.equal(s.get(other,a),undefined);
 }finally{s.close();}
});
test('authorized prefix commands delete before execution, send standalone responses and never ban in fakeban',async()=>{
 const s=new ModerationStore(':memory:');try{
 const events:string[]=[],posts:string[]=[],dm:string[]=[],logs:string[]=[];
 const all=P.ManageRoles|P.BanMembers|P.KickMembers|P.ModerateMembers;
 const a=member(actorId,10,all),me=member(bot,20,all),t=member(targetId,2,0n,{kick:async()=>{events.push('kick');},ban:async()=>{events.push('ban');},add:async()=>{events.push('role');},timeout:async(ms)=>{events.push('timeout:'+ms);}});
 const guild={id:g,ownerId:owner,members:{fetch:async({user}:{user:string})=>user===actorId?a:t,fetchMe:async()=>me},roles:{fetch:async()=>new Map([[roleId,role(roleId,'Membro',3)]])}};
 const logger={emit:async(_g:unknown,k:string,title:string)=>{logs.push(k+':'+title);}} as unknown as StaffLogs;
 function msg(content:string,deletable=true){return {content,guild,guildId:g,author:{id:actorId,send:async(x:{content:string})=>{dm.push(x.content);}},deletable,delete:async()=>{events.push('delete');},channel:{isSendable:()=>true,send:async(x:unknown)=>{events.push('send');posts.push(JSON.stringify(x));}}} as unknown as Message<true>;}
 await moderationCommand(msg('.fakeban '+targetId),s,logger);assert.deepEqual(events,['delete','send']);assert(posts[0].includes('Simulação'));assert.deepEqual(JSON.parse(posts[0]).allowedMentions,{parse:[],users:[targetId]});assert(!JSON.parse(posts[0]).embeds);assert(logs[0].startsWith('logs:'));
 events.length=0;await moderationCommand(msg('.kick '+targetId+' Spam'),s,logger);assert.deepEqual(events,['delete','kick','send']);assert(logs[1].startsWith('punicoes:'));
 events.length=0;await moderationCommand(msg('.ban '+targetId,false),s,logger);assert.deepEqual(events,['send']);assert(JSON.parse(posts.at(-1)!).content.includes('Gerenciar mensagens'));assert.equal(dm.length,0);
 await moderationCommand(msg('.warn '+targetId+' Flood'),s,logger);assert.equal(s.warnings(g,targetId),1);
 events.length=0;await moderationCommand(msg('.up '+targetId+' Membro'),s,logger);assert.deepEqual(events,['delete','role','send']);
 events.length=0;const beforeDm=dm.length;await moderationCommand(msg('.up '+targetId+' Desconhecido'),s,logger);assert.deepEqual(events,['delete','send']);assert.equal(dm.length,beforeDm);assert.equal(JSON.parse(posts.at(-1)!).content,'⚠️ Cargo não encontrado ou nome duplicado. Use o ID ou a menção.');
 events.length=0;await moderationCommand(msg('.mute '+targetId+' 10m Spam'),s,logger);assert.deepEqual(events,['delete','timeout:600000','send']);assert(posts.at(-1)?.includes('10m'));
 events.length=0;await moderationCommand(msg('.unmute '+targetId+' Revisado'),s,logger);assert.deepEqual(events,['delete','timeout:null','send']);
 events.length=0;await moderationCommand(msg('.mute '+targetId+' 29d'),s,logger);assert.deepEqual(events,['delete','send']);assert(JSON.parse(posts.at(-1)!).content.includes('28 dias'));assert.equal(dm.length,0);
 for(const command of ['up','ban','kick','warn','fakeban','mute','unmute']){events.length=0;await moderationCommand(msg('.'+command),s,logger);assert.deepEqual(events,['delete','send']);assert(JSON.parse(posts.at(-1)!).content.startsWith('⚠️ Use .'+command+' @membro '));assert.equal(dm.length,0);}
 assert.throws(()=>parseModeration('.mute'),/10m/);
 events.length=0;const denied=msg('.ban '+targetId);(denied.guild.members as unknown as {fetch:()=>Promise<GuildMember>}).fetch=async()=>member(actorId,10,0n);await moderationCommand(denied,s,logger);assert.deepEqual(events,['send']);assert(JSON.parse(posts.at(-1)!).content.includes('permissão'));assert.equal(dm.length,0);
 }finally{s.close();}
});
test('prefix log status and disable share the slash configuration and delete invocations',async()=>{
 const s=new StaffLogStore(':memory:');try{
 s.configure(g,roleId,{punicoes:other});const logger=new StaffLogs(s),messages:string[]=[];let deletes=0;
 function msg(content:string,allowed=true){return {content,author:{id:actorId,send:async(x:{content:string})=>{messages.push(x.content);}},guild:{id:g,members:{fetch:async()=>({permissions:new PermissionsBitField(allowed?P.ManageGuild:0n)})}},deletable:true,delete:async()=>{deletes++;}} as unknown as Message<true>;}
 await logger.prefix(msg('.logs status'));assert.equal(deletes,1);assert(messages[0].includes(other));
 await logger.prefix(msg('.logs desativar',false));assert(s.get(g,'punicoes'));assert.equal(deletes,1);
 await logger.prefix(msg('.log desativar'));assert.equal(deletes,2);assert.equal(s.list(g).length,0);
 }finally{s.close();}
});

test('mute duration has bounded native timeout units and requires a valid duration',()=>{
 assert.deepEqual(parseMuteDuration('10m Spam'),{ms:600000,label:'10m',reason:'Spam'});
 assert.equal(parseMuteDuration('28d').ms,2419200000);assert.equal(parseMuteDuration('5').ms,300000);
 for(const x of ['','0','29d','-1m','5.5h','99999999999999d','abc'])assert.throws(()=>parseMuteDuration(x));
 const a=member(actorId,10,P.ModerateMembers),t=member(targetId,2,0n),me=member(bot,20,P.ModerateMembers);
 authorizeAction('mute',a,t,me);authorizeAction('unmute',a,t,me);
 assert.throws(()=>authorizeAction('mute',member(actorId,10,0n),t,me));
 assert.throws(()=>authorizeAction('mute',a,t,member(bot,20,0n)));
 assert.throws(()=>authorizeAction('mute',a,{...t,moderatable:false} as GuildMember,me));
});

test('public moderation notices are compact, mention only the target and label simulated bans',()=>{
 assert.equal(moderationNotice('mute',targetId,'Spam','1d'),'🔇 <@'+targetId+'> tomou mute por **1d** — **Motivo:** Spam');
 assert(moderationNotice('ban',targetId,'@everyone').includes('@\u200beveryone'));
 assert(moderationNotice('fakeban',targetId,'Teste').includes('não foi banido'));
 assert(moderationNotice('up',targetId,'Atribuição',undefined,roleId).includes('<@&'+roleId+'>'));
});

test('punição rápida alterna por moderador e servidor, padrão desativado',()=>{
 const s=new ModerationStore(':memory:');try{assert(!s.quick(g,actorId));assert(s.toggleQuick(g,actorId));assert(s.quick(g,actorId));assert(!s.quick(g,other));assert(!s.quick(other,actorId));assert.equal(s.toggleQuick(g,actorId),false);assert(!s.quick(g,actorId));assert(isKnownPrefixCommand('.punicaorapida'));}finally{s.close();}
});
test('confirmação de ban tem apenas dois botões e prazo definido',()=>{
 const payload=banConfirmation('a'.repeat(32),actorId,targetId,'Spam');const json=JSON.stringify(payload);assert(json.includes('Tem certeza que deseja banir essa pessoa?'));assert(json.includes('60 segundos'));assert(json.includes('nyvox:ban:confirm:'));assert(json.includes('nyvox:ban:cancel:'));assert.deepEqual(payload.allowedMentions,{parse:[]});
});

test('ban requires actor confirmation, cancel/replay are safe, and quick punishment toggles execution',async()=>{
 const s=new ModerationStore(':memory:');try{
 const all=P.BanMembers,me=member(bot,20,all);
 let actor=member(actorId,10,all),bans=0;
 const t=member(targetId,2,0n,{ban:async()=>{bans++;}});
 const guild={id:g,ownerId:owner,members:{fetch:async({user}:{user:string})=>user===actorId?actor:t,fetchMe:async()=>me}};
 const logger={emit:async()=>{}} as unknown as StaffLogs;
 const posts:unknown[]=[],answers:unknown[]=[];
 let messageNumber=0;
 function msg(content:string){return {content,guild,guildId:g,channelId:other,author:{id:actorId},deletable:true,delete:async()=>{},channel:{isSendable:()=>true,send:async(x:unknown)=>{posts.push(x);return {id:String(++messageNumber),edit:async(y:unknown)=>answers.push(y)};}}} as unknown as Message<true>;}
 function prompt(){return JSON.parse(JSON.stringify(posts.at(-1))) as {components:{components:{custom_id:string}[]}[]};}
 function click(id:string,user=actorId,message=String(messageNumber)){
  const result={customId:id,user:{id:user},guild,channelId:other,message:{id:message,author:{id:bot}},client:{user:{id:bot}},deferred:false,replied:false,reply:async(x:unknown)=>{answers.push(x);result.replied=true;},update:async(x:unknown)=>{answers.push(x);result.replied=true;},deferUpdate:async()=>{result.deferred=true;},editReply:async(x:unknown)=>{answers.push(x);}};
  return result as unknown as ButtonInteraction;
 }
 await moderationCommand(msg('.ban '+targetId+' Spam'),s,logger);assert.equal(bans,0);
 let row=prompt().components[1].components;const confirm=row[0].custom_id,cancel=row[1].custom_id;
 await banInteraction(click(confirm,other),s,logger);assert.equal(bans,0);
 await banInteraction(click(confirm,actorId,'wrong'),s,logger);assert.equal(bans,0);
 await banInteraction(click(cancel),s,logger);assert.equal(bans,0);
 await banInteraction(click(confirm),s,logger);assert.equal(bans,0);
 await moderationCommand(msg('.ban '+targetId),s,logger);row=prompt().components[1].components;
 actor=member(actorId,10,0n);await banInteraction(click(row[0].custom_id),s,logger);assert.equal(bans,0);
 actor=member(actorId,10,all);await moderationCommand(msg('.ban '+targetId),s,logger);row=prompt().components[1].components;
 await banInteraction(click(row[0].custom_id),s,logger);assert.equal(bans,1);
 await banInteraction(click(row[0].custom_id),s,logger);assert.equal(bans,1);
 await quickPunishmentCommand(msg('.punicaorapida'),s);assert(s.quick(g,actorId));
 await moderationCommand(msg('.ban '+targetId),s,logger);assert.equal(bans,2);
 await quickPunishmentCommand(msg('.punicaorapida'),s);assert(!s.quick(g,actorId));
 await moderationCommand(msg('.ban '+targetId),s,logger);assert.equal(bans,2);await banInteraction(click(prompt().components[1].components[1].custom_id),s,logger);
 assert(answers.length>0);
 }finally{s.close();}
});

test('moderation diagnoses Discord REST failures without exposing upstream payloads',()=>{
 assert(moderationError({code:50013,message:'secret'}).includes('permissões'));assert(!moderationError({code:50013,message:'secret'}).includes('secret'));
 assert(moderationError({code:50001}).includes('acesso'));assert(moderationError({code:10007}).includes('Membro'));assert(moderationError(new Error('secret')).includes('.modstatus'));
 assert(isKnownPrefixCommand('.modstatus'));
});
test('diagnostic is read-only and reports channel and role permissions',async()=>{
 const all=P.ManageRoles|P.ModerateMembers|P.BanMembers|P.KickMembers;
 const a=member(actorId,10,all),me=member(bot,20,all);
 const out:string[]=[];
 const m={content:'.modstatus',author:{id:actorId},guild:{members:{fetch:async()=>a,fetchMe:async()=>me}},channel:{isSendable:()=>true,isThread:()=>false,permissionsFor:()=>new PermissionsBitField(P.SendMessages),send:async(x:{content:string})=>out.push(x.content)}} as unknown as Message<true>;
 assert(await moderationStatus(m));assert(out[0].includes('Gerenciar cargos (.up): você OK | Nyvox OK'));assert(out[0].includes('apagar comandos: FALTANDO'));
});
test('moderation falls back to DM when the channel cannot send errors',async()=>{
 const store=new ModerationStore(':memory:');try{
  const out:string[]=[];const m={content:'.up',guild:{members:{fetch:async()=>member(actorId,10,0n)}},author:{id:actorId,send:async(x:{content:string})=>out.push(x.content)},channel:{isSendable:()=>true,send:async()=>{throw Error('no send');}}} as unknown as Message<true>;
  assert(await moderationCommand(m,store,{emit:async()=>{}} as unknown as StaffLogs));assert(out[0].includes('permissão necessária'));
 }finally{store.close();}
});
