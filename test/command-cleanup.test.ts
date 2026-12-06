import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Message} from 'discord.js';
import {isKnownPrefixCommand,cleanupInvocation,commandReply,removeInvocation} from '../src/command-cleanup.ts';
const hz=process.env.NYVOX_OWNER_HZ_ID??'1339727259300397178';
const other='111111111111111111';
function fake(content:string,user=hz,deletable=true){
 let deletes=0,sends=0,replies=0;
 const m={content,author:{id:user,bot:false},webhookId:null,system:false,inGuild:()=>true,deletable,delete:async()=>{deletes++;},channel:{isSendable:()=>true,send:async()=>{sends++;return {id:'sent'};}},reply:async()=>{replies++;return {id:'reply'};}};
 return {m:m as unknown as Message,get deletes(){return deletes;},get sends(){return sends;},get replies(){return replies;}};
}
test('cleanup recognizes implemented commands including invalid arguments, not ordinary text',()=>{
 for(const cmd of ['.ping','.ajuda','.pagar @x 1','.antiscam status','.appbuilder','.parceriabiox','.say texto','.changeatualizar','.cloud','.sorteio'])assert(isKnownPrefixCommand(cmd),cmd);
 for(const msg of ['oi','.texto desconhecido','.','.pingando','https://example.com','/ping'])assert(!isKnownPrefixCommand(msg),msg);
});
test('cleanup affects only founder commands, respects permission and deletes once',async()=>{
 const a=fake('.ping');assert(await cleanupInvocation(a.m));assert(await cleanupInvocation(a.m));assert.equal(a.deletes,1);
 for(const x of [fake('mensagem comum'),fake('.desconhecido'),fake('.ping',other),fake('.ping',hz,false)]){assert.equal(await cleanupInvocation(x.m),false);assert.equal(x.deletes,0);}
 const already=fake('.say oi');assert(await removeInvocation(already.m));assert(await cleanupInvocation(already.m));assert.equal(already.deletes,1);
});
test('founder command response is standalone, normal member response is unchanged',async()=>{
 const a=fake('.ping'),b=fake('.ping',other);
 assert.equal((await commandReply(a.m,{content:'pong'})).id,'sent');assert.equal(a.sends,1);assert.equal(a.replies,0);
 assert.equal((await commandReply(b.m,{content:'pong'})).id,'reply');assert.equal(b.replies,1);assert.equal(b.sends,0);
});
