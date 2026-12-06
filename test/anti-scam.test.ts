import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PermissionFlagsBits as P,PermissionsBitField,ChannelType} from 'discord.js';
import type {Message,GuildMember} from 'discord.js';
import {AntiScamStore,parseAntiScam,protectedMember,antiScamMessage,antiScamCommand} from '../src/anti-scam.ts';
const g='111111111111111111',c='222222222222222222',other='333333333333333333',u='444444444444444444';
test('explicit channel binding, status, disable and guild isolation',()=>{
 const s=new AntiScamStore(':memory:');try{assert.deepEqual(parseAntiScam('.antiscam ativar <#'+c+'>'),{action:'enable',channel:c});assert.deepEqual(parseAntiScam('.antiscam'),{action:'status'});assert.throws(()=>parseAntiScam('.antiscam ativar anti-scam'));assert.equal(parseAntiScam('.ping'),null);s.set(g,c);assert.equal(s.get(g),c);assert.equal(s.get(other),undefined);s.set(g,other);assert.equal(s.get(g),other);assert(s.disable(g));assert.equal(s.get(g),undefined);}finally{s.close();}
});
function fakeMember(bits:bigint[]=[],kickable=true){let kicks=0;return {id:u,guild:{ownerId:other},user:{bot:false},permissions:new PermissionsBitField(bits),kickable,kick:async()=>{kicks++;},get kicks(){return kicks;}};}
test('only ordinary members are eligible for kick',()=>{
 for(const bit of [P.Administrator,P.ManageGuild,P.KickMembers,P.BanMembers,P.ModerateMembers])assert(protectedMember(fakeMember([bit]) as unknown as GuildMember));
 assert(!protectedMember(fakeMember() as unknown as GuildMember));
});
test('anti-scam enforces exact channel, handles attachments, excludes bots and deduplicates kicks',async()=>{
 const s=new AntiScamStore(':memory:');try{s.set(g,c);const member=fakeMember();let deleted=0;const m={author:{id:u,bot:false},webhookId:null,system:false,guildId:g,channelId:c,content:'',guild:{members:{fetch:async()=>member}},deletable:true,delete:async()=>{deleted++;}};
 assert.equal(await antiScamMessage({...m,channelId:other} as unknown as Message<true>,s),false);
 assert.equal(await antiScamMessage({...m,author:{id:u,bot:true}} as unknown as Message<true>,s),false);
 assert.equal(await antiScamMessage({...m,webhookId:'hook'} as unknown as Message<true>,s),false);
 await Promise.all([antiScamMessage(m as unknown as Message<true>,s),antiScamMessage(m as unknown as Message<true>,s)]);assert.equal(member.kicks,1);assert.equal(deleted,1);
 const staff=fakeMember([P.KickMembers]);assert.equal(await antiScamMessage({...m,guild:{members:{fetch:async()=>staff}}} as unknown as Message<true>,s),false);assert.equal(staff.kicks,0);
 s.disable(g);assert.equal(await antiScamMessage(m as unknown as Message<true>,s),false);
 }finally{s.close();}
});
test('configuration requires permission and publishes warning before enabling',async()=>{
 const s=new AntiScamStore(':memory:');try{let sent=0;const replies:string[]=[];const channel={type:ChannelType.GuildText,id:c,guildId:g,permissionsFor:()=>new PermissionsBitField([P.ViewChannel,P.SendMessages,P.ReadMessageHistory]),send:async()=>{assert.equal(s.get(g),undefined);sent++;}};
 const m={content:'.antiscam ativar <#'+c+'>',guild:{id:g,channels:{fetch:async()=>channel},members:{fetchMe:async()=>({permissions:new PermissionsBitField(P.KickMembers)})}},member:{permissions:new PermissionsBitField(P.ManageGuild)},reply:async(x:{content:string})=>{replies.push(x.content);}};
 await antiScamCommand(m as unknown as Message<true>,s);assert.equal(sent,0);assert.equal(s.get(g),undefined);
 m.member.permissions=new PermissionsBitField([P.ManageGuild,P.KickMembers]);await antiScamCommand(m as unknown as Message<true>,s);assert.equal(sent,1);assert.equal(s.get(g),c);
 }finally{s.close();}
});
