import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MessageFlags} from 'discord.js';
import type {Message} from 'discord.js';
import {publishSay} from '../src/say.ts';

function mock(content='.say Olá, comunidade!\n**Teste**',options:{owner?:boolean;deletable?:boolean;deleteFails?:boolean;sendFails?:boolean;canSend?:boolean}={}){
 const order:string[]=[];const sent:any[]=[];const dm:string[]=[];
 const m={content,id:'123456789012345678',guildId:'guild',inGuild:()=>true,author:{id:options.owner===false?'100000000000000001':(process.env.NYVOX_OWNER_HZ_ID??'1339727259300397178'),bot:false,send:async(p:{content:string})=>{dm.push(p.content);}},client:{user:{id:'bot'}},deletable:options.deletable!==false,delete:async()=>{order.push('delete');if(options.deleteFails)throw Error('delete');},channel:{isSendable:()=>true,isThread:()=>false,permissionsFor:()=>({has:()=>options.canSend!==false}),send:async(p:unknown)=>{order.push('send');if(options.sendFails)throw Error('send');sent.push(p);}}} as unknown as Message;
 const record=()=>{order.push('audit');};
 return {m,order,sent,dm,record};
}
test('say removes invocation before publishing plain standalone text and audits success',async()=>{
 const x=mock();assert(await publishSay(x.m,x.record));assert.deepEqual(x.order,['delete','send','audit']);assert.equal(x.sent[0].content,'Olá, comunidade!\n**Teste**');assert.deepEqual(x.sent[0].allowedMentions,{parse:[]});assert.equal(x.sent[0].flags,MessageFlags.SuppressEmbeds);assert.equal(x.sent[0].nonce,x.m.id);assert(x.sent[0].enforceNonce);assert.equal(x.dm.length,0);
});
test('say is private on failure and never publishes without permission or successful deletion',async()=>{
 for(const options of [{owner:false},{deletable:false},{canSend:false},{deleteFails:true}]){
  const x=mock('.say Teste',options);assert(await publishSay(x.m,x.record));assert(!x.order.includes('send'));assert(!x.order.includes('audit'));assert.equal(x.dm.length,1);
 }
 const x=mock('.say Teste',{sendFails:true});assert(await publishSay(x.m,x.record));assert.deepEqual(x.order,['delete','send']);assert(x.dm[0].includes('Teste'));
});
test('say does not intercept other commands and rejects missing text',async()=>{
 const x=mock('.sayhello teste');assert.equal(await publishSay(x.m,x.record),false);assert.deepEqual(x.order,[]);
 const y=mock('.say');assert(await publishSay(y.m,y.record));assert.deepEqual(y.order,[]);assert.equal(y.dm.length,1);
});
