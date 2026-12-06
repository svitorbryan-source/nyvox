import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ChannelType,MessageFlags,PermissionFlagsBits as P,PermissionsBitField} from 'discord.js';
import type {ButtonInteraction,ModalSubmitInteraction,Client,TextChannel} from 'discord.js';
import {EventRequests} from '../src/event-requests-store.ts';
import {eventRequestInteraction,requestDM,requestModal,reviewCard,publicEvent,privateReview,tickRequests} from '../src/event-requests.ts';
import {CommunityStore} from '../src/community-store.ts';
import {communityPanel} from '../src/community.ts';
import {Economy} from '../src/economy.ts';
const g='111111111111111111',other='222222222222222222',review='333333333333333333',pub='444444444444444444',u='555555555555555555',v='666666666666666666',mid='777777777777777777',panel='888888888888888888',owner=process.env.NYVOX_OWNER_HZ_ID??'1339727259300397178',bot='999999999999999999';
const now=Date.parse('2026-12-06T22:00:00Z');
test('event requests persist state, isolate guilds, block duplicate decisions and registrations',()=>{
 const s=new EventRequests(':memory:');try{
 assert.throws(()=>s.submit(g,u,'Evento','Descrição','Prêmio','',now));s.configure(g,review);
 const r=s.submit(g,u,'Evento','Descrição','Prêmio','',now);assert.equal(r.status,'pending');assert.equal(s.get(other,r.id),undefined);
 assert.throws(()=>s.submit(g,u,'Outro','Descrição','Prêmio','',now+999999));assert.throws(()=>s.configure(g,pub));
 assert.throws(()=>s.decide(g,r.id,owner,'approved',pub));s.reviewPosted(g,r.id,mid);
 assert.equal(s.decide(g,r.id,owner,'approved',pub,now).status,'approved');assert.throws(()=>s.decide(g,r.id,owner,'rejected',null));assert.throws(()=>s.join(g,r.id,v));
 s.publicPosted(g,r.id,panel);assert.equal(s.join(g,r.id,v),true);assert.equal(s.count(r.id),1);assert.equal(s.join(g,r.id,v),false);assert.equal(s.count(r.id),0);
 s.end(g,r.id);assert.throws(()=>s.join(g,r.id,v));assert.equal(s.mine(g,u)[0].status,'closed');assert.equal(s.mine(g,v).length,0);
 const q=s.submit(g,u,'Outro','Descrição','Prêmio','',now+999999);s.reviewPosted(g,q.id,mid);s.decide(g,q.id,owner,'rejected',null);assert.throws(()=>s.join(g,q.id,v));assert(requestDM(s.get(g,q.id)!,'decision').content.includes('recusada'));
 }finally{s.close();}
});
test('redesigned panels and request messages expose actual controls and private status',()=>{
 const s=new EventRequests(':memory:');try{s.configure(g,review);const r=s.submit(g,u,'Evento','Descrição','Prêmio','Observação',now);
 assert.equal(requestModal(u).toJSON().components.length,4);
 assert.equal(reviewCard(r).flags,MessageFlags.IsComponentsV2);assert(JSON.stringify(reviewCard(r).components.map(x=>x.toJSON())).includes('Aprovar'));
 assert(requestDM(r,'sent').content.includes('sendo analisada'));
 const events=JSON.stringify(communityPanel('eventos').components.map(x=>x.toJSON()));assert(events.includes('Solicitar evento'));assert(events.includes('Minhas solicitações'));
 assert(JSON.stringify(communityPanel('showcase').components.map(x=>x.toJSON())).includes('Ver publicações'));assert(JSON.stringify(communityPanel('sugestoes').components.map(x=>x.toJSON())).includes('Ver sugestões'));
 assert(!privateReview({permissionsFor:()=>new PermissionsBitField(P.ViewChannel),guild:{roles:{everyone:{}}}} as unknown as TextChannel));
 assert(privateReview({permissionsFor:()=>new PermissionsBitField(),guild:{roles:{everyone:{}}}} as unknown as TextChannel));
 }finally{s.close();}
});
test('full request review workflow sends confirmation, rejects ordinary reviewers, posts approved event and sends decision DM',async()=>{
 const s=new EventRequests(':memory:'),c=new CommunityStore(':memory:'),db=new Economy(':memory:');
 try{
 s.configure(g,review);c.setPanel(g,'eventos',pub,panel);
 const dms:string[]=[],replies:string[]=[],sent:string[]=[];const messages=new Map<string,{id:string;author:{id:string};edit:()=>Promise<void>}>();
 const guild={roles:{everyone:{id:g}},members:{me:{id:bot}}};
 function ch(id:string,priv:boolean){return {id,type:ChannelType.GuildText,guildId:g,guild,permissionsFor:(who:{id:string})=>new PermissionsBitField(who.id===g?(priv?0n:P.ViewChannel):[P.ViewChannel,P.SendMessages,P.ReadMessageHistory]),send:async(x:unknown)=>{sent.push(id);const msg={id:id===review?mid:panel,author:{id:bot},edit:async()=>{}};messages.set(msg.id,msg);return msg;},messages:{fetch:async(id:string)=>messages.get(id)}};}
 const client={user:{id:bot},isReady:()=>true,channels:{fetch:async(id:string)=>id===review?ch(review,true):id===pub?ch(pub,false):null},users:{fetch:async()=>({send:async(x:{content:string})=>{dms.push(x.content);}})}};
 const basic={guild,guildId:g,channelId:pub,user:{id:u,bot:false},client,deferred:false,replied:false,reply:async(x:{content:string})=>{replies.push(x.content);},editReply:async(x:{content:string})=>{replies.push(x.content);},deferReply:async function(this:{deferred:boolean}){this.deferred=true;}};
 const modal={...basic,customId:'nyvox:eventreq:submit:'+u,isButton:()=>false,isModalSubmit:()=>true,fields:{getTextInputValue:(id:string)=>({title:'Evento',body:'Descrição',prize:'Prêmio',notes:''}[id]??'')}};
 await eventRequestInteraction(modal as unknown as ModalSubmitInteraction,s,c,db,()=>false);
 const r=s.mine(g,u)[0];assert(r);assert.equal(r.review_message,mid);assert.equal(dms.length,1);assert(dms[0].includes('Solicitação enviada'));assert.equal(sent[0],review);
 const decision={...basic,channelId:review,customId:'nyvox:eventreq:approve:'+r.id,isButton:()=>true,isModalSubmit:()=>false,message:messages.get(mid),memberPermissions:new PermissionsBitField(P.ManageGuild),id:'decision'};
 await eventRequestInteraction(decision as unknown as ButtonInteraction,s,c,db,()=>false);assert.equal(s.get(g,r.id)?.status,'pending');
 await eventRequestInteraction({...decision,user:{id:owner,bot:false}} as unknown as ButtonInteraction,s,c,db,()=>false);
 const final=s.get(g,r.id)!;assert.equal(final.status,'approved');assert.equal(final.public_message,panel);assert.equal(dms.length,2);assert(dms[1].includes('Solicitação aprovada'));assert.equal(sent[1],pub);
 assert(JSON.stringify(publicEvent(final,0).components.map(x=>x.toJSON())).includes('Participar'));
 await tickRequests(client as unknown as Client,s,()=>false);assert.equal(dms.length,2);assert.equal(sent.length,2);
 }finally{s.close();c.close();db.close();}
});
