import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PermissionFlagsBits as P,PermissionsBitField,ChannelType} from 'discord.js';
import type {Message,GuildMember} from 'discord.js';
import {AntiScamStore,parseAntiScam,protectedMember,antiScamMessage,antiScamCommand,ANTI_SCAM_WARNING,kickNotice} from '../src/anti-scam.ts';
const g='111111111111111111',c='222222222222222222',other='333333333333333333',u='444444444444444444';
test('explicit channel binding, status, disable and guild isolation',()=>{
 const s=new AntiScamStore(':memory:');try{assert.deepEqual(parseAntiScam('.antiscam ativar <#'+c+'>'),{action:'enable',channel:c});assert.deepEqual(parseAntiScam('.antiscam'),{action:'status'});assert.throws(()=>parseAntiScam('.antiscam ativar anti-scam'));assert.equal(parseAntiScam('.ping'),null);s.set(g,c);assert.equal(s.get(g),c);assert.equal(s.get(other),undefined);s.set(g,other);assert.equal(s.get(g),other);assert(s.disable(g));assert.equal(s.get(g),undefined);}finally{if(savedOwners[0]===undefined)delete process.env.NYVOX_OWNER_HZ_ID;else process.env.NYVOX_OWNER_HZ_ID=savedOwners[0];if(savedOwners[1]===undefined)delete process.env.NYVOX_OWNER_JK_ID;else process.env.NYVOX_OWNER_JK_ID=savedOwners[1];if(savedOwners[2]===undefined)delete process.env.NYVOX_OWNER_K4_ID;else process.env.NYVOX_OWNER_K4_ID=savedOwners[2];s.close();}
});
function fakeMember(bits:bigint[]=[],kickable=true){let kicks=0;return {id:u,guild:{ownerId:other},user:{bot:false},permissions:new PermissionsBitField(bits),kickable,kick:async()=>{kicks++;},get kicks(){return kicks;}};}
test('only ordinary members are eligible for kick',()=>{
 for(const bit of [P.Administrator,P.ManageGuild,P.KickMembers,P.BanMembers,P.ModerateMembers])assert(protectedMember(fakeMember([bit]) as unknown as GuildMember));
 assert(!protectedMember(fakeMember() as unknown as GuildMember));
});
test('anti-scam enforces exact channel, handles attachments, excludes bots and deduplicates kicks',async()=>{
 const s=new AntiScamStore(':memory:');try{s.set(g,c);const member=fakeMember();let deleted=0;const notices:{content:string;allowedMentions:{parse:string[]}}[]=[];const m={author:{id:u,bot:false,username:'Teste'},channel:{isSendable:()=>true,send:async(x:{content:string;allowedMentions:{parse:string[]}})=>{notices.push(x);}},webhookId:null,system:false,guildId:g,channelId:c,content:'',guild:{members:{fetch:async()=>member}},deletable:true,delete:async()=>{deleted++;}};
 assert.equal(await antiScamMessage({...m,channelId:other} as unknown as Message<true>,s),false);
 assert.equal(await antiScamMessage({...m,author:{id:u,bot:true}} as unknown as Message<true>,s),false);
 assert.equal(await antiScamMessage({...m,webhookId:'hook'} as unknown as Message<true>,s),false);
 await Promise.all([antiScamMessage(m as unknown as Message<true>,s),antiScamMessage(m as unknown as Message<true>,s)]);assert.equal(member.kicks,1);assert.equal(deleted,1);assert.equal(notices.length,1);assert(notices[0].content.includes('<@'+u+'>'));assert.deepEqual(notices[0].allowedMentions.parse,[]);
 const staff=fakeMember([P.KickMembers]);assert.equal(await antiScamMessage({...m,guild:{members:{fetch:async()=>staff}}} as unknown as Message<true>,s),false);assert.equal(staff.kicks,0);const failed={...member,kick:async()=>{throw Error('missing permissions');}};await antiScamMessage({...m,guild:{members:{fetch:async()=>failed}}} as unknown as Message<true>,s);assert.equal(notices.length,1);
 s.disable(g);assert.equal(await antiScamMessage(m as unknown as Message<true>,s),false);
 }finally{s.close();}
});
test('configuration requires permission and publishes warning before enabling',async()=>{
 const s=new AntiScamStore(':memory:');const savedOwners=[process.env.NYVOX_OWNER_HZ_ID,process.env.NYVOX_OWNER_JK_ID,process.env.NYVOX_OWNER_K4_ID];process.env.NYVOX_OWNER_HZ_ID='1339727259300397178';process.env.NYVOX_OWNER_JK_ID='1470421990744784978';process.env.NYVOX_OWNER_K4_ID='808786374294896691';try{let sent=0;const replies:string[]=[];const channel={type:ChannelType.GuildText,id:c,guildId:g,permissionsFor:()=>new PermissionsBitField([P.ViewChannel,P.SendMessages,P.ReadMessageHistory]),send:async()=>{assert.equal(s.get(g),undefined);sent++;}};
 const m={author:{id:u,bot:false},attachments:{size:0,first:()=>undefined},content:'.antiscam ativar <#'+c+'>',guild:{id:g,channels:{fetch:async()=>channel},members:{fetchMe:async()=>({permissions:new PermissionsBitField(P.KickMembers)})}},member:{permissions:new PermissionsBitField(P.ManageGuild)},reply:async(x:{content:string})=>{replies.push(x.content);}};
 await antiScamCommand(m as unknown as Message<true>,s);assert.equal(sent,0);assert.equal(s.get(g),undefined);
 m.author.id='1470421990744784978';m.member.permissions=new PermissionsBitField([P.ManageGuild,P.KickMembers]);await antiScamCommand(m as unknown as Message<true>,s);assert.equal(sent,1);assert.equal(s.get(g),c);
 }finally{process.env.NYVOX_OWNER_HZ_ID=savedOwners[0]??'';process.env.NYVOX_OWNER_JK_ID=savedOwners[1]??'';process.env.NYVOX_OWNER_K4_ID=savedOwners[2]??'';s.close();}
});

test('warning uses prominent heading, and refreshing active channel edits only the bot warning',async()=>{
 const s=new AntiScamStore(':memory:');const savedOwners=[process.env.NYVOX_OWNER_HZ_ID,process.env.NYVOX_OWNER_JK_ID,process.env.NYVOX_OWNER_K4_ID];process.env.NYVOX_OWNER_HZ_ID='1339727259300397178';process.env.NYVOX_OWNER_JK_ID='1470421990744784978';process.env.NYVOX_OWNER_K4_ID='808786374294896691';try{
 s.set(g,c);assert(ANTI_SCAM_WARNING.startsWith('# '));assert(kickNotice(u,'teste').includes('Kick realizado com sucesso'));
 let edits=0,sends=0,standalone=0;const own={author:{id:'bot'},content:ANTI_SCAM_WARNING,edit:async(x:{content:string})=>{assert.equal(x.content,ANTI_SCAM_WARNING);edits++;}};
 const otherMsg={author:{id:'other'},content:ANTI_SCAM_WARNING,edit:async()=>{throw Error('must not edit another user');}};
 const channel={type:ChannelType.GuildText,id:c,guildId:g,permissionsFor:()=>new PermissionsBitField([P.ViewChannel,P.SendMessages,P.ReadMessageHistory]),messages:{fetch:async()=>[otherMsg,own]},send:async()=>{sends++;}};
 const m={author:{id:process.env.NYVOX_OWNER_HZ_ID??'1339727259300397178',bot:false},attachments:{size:0,first:()=>undefined},channel:{isSendable:()=>true,send:async()=>{standalone++;}},content:'.antiscam ativar <#'+c+'>',guild:{id:g,channels:{fetch:async()=>channel},members:{fetchMe:async()=>({id:'bot',permissions:new PermissionsBitField(P.KickMembers)})}},member:{permissions:new PermissionsBitField([P.ManageGuild,P.KickMembers])},reply:async()=>{throw Error('founder must receive standalone response');}};
 await antiScamCommand(m as unknown as Message<true>,s);assert.equal(edits,1);assert.equal(sends,0);assert.equal(standalone,1);assert.equal(s.get(g),c);
 }finally{s.close();}
});
