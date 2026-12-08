import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {MessageFlags,MessageType,ChannelType} from 'discord.js';
import type {Message} from 'discord.js';
import {StaffRankStore,staffRankView,staffPoints,staffRankRoleIds,staffRankMessageEligible,sameRankComponents} from '../src/staff-rank.ts';
import {TicketStore} from '../src/ticket-store.ts';
import {ModerationStore} from '../src/moderation.ts';
import {isKnownPrefixCommand} from '../src/command-cleanup.ts';
const id=(n:number)=>'123456789012345'+String(n).padStart(3,'0');
test('ranking uses real persistent counts, isolates servers, counts each ticket and successful punishment once',()=>{
 const dir=mkdtempSync(join(tmpdir(),'nyvox-rank-')),path=join(dir,'rank.sqlite'),tickets=new TicketStore(path),mod=new ModerationStore(path);
 let rank=new StaffRankStore(path);
 try{
  const g=id(1),u=id(2),v=id(3),role=id(4),c=id(5),now=Date.now();
  rank.configure(g,c,id(6),[role]);assert(rank.countMessage(g,u,id(10),now,now));assert(!rank.countMessage(g,u,id(10),now,now));assert(rank.countMessage(g,u,id(11),now,now));assert(!rank.countMessage(g,u,id(12),now-86400001,now));assert(!rank.countMessage(id(90),u,id(13),now,now));
  const cfg={guild:g,role,category:id(8),panel:c,message:id(6)};
  const t=tickets.reserve(cfg,v,'suporte',id(20),now);tickets.attach(g,t.id,id(21));tickets.claim(g,t.id,u);tickets.finish(g,t.id,v,now);
  const own=tickets.reserve(cfg,u,'suporte',id(22),now);tickets.attach(g,own.id,id(23));tickets.finish(g,own.id,u,now);
  for(const action of ['ban','kick','warn','mute','fakeban','up','unmute'] as const){mod.finish(g,mod.create(g,u,v,action,'Teste'),true);}
  mod.finish(g,mod.create(g,u,v,'ban','Falhou'),false);
  mod.create(g,u,v,'warn','Pendente');mod.finish(id(90),mod.create(id(90),u,v,'ban','Outro servidor'),true);
  assert.deepEqual(rank.rows(g),[{member:u,messages:2,tickets:1,punishments:4,points:27}]);assert.equal(staffPoints(62900,40,94),63570);
  rank.close();rank=new StaffRankStore(path);assert.equal(rank.rows(g)[0].points,27);rank.disable(g);assert(!rank.countMessage(g,u,id(13),now,now));assert.equal(rank.rows(g)[0].points,27);
 }finally{rank.close();tickets.close();mod.close();rmSync(dir,{recursive:true,force:true});}
});
test('ranking layout is neutral, top ten, real user mentions and no mass notifications or banner',()=>{
 const rows=Array.from({length:12},(_,i)=>({member:id(i+1),messages:10,tickets:2,punishments:3,points:35}));
 const p=staffRankView(rows),json=JSON.stringify(p.components);assert.equal(p.flags,MessageFlags.IsComponentsV2);assert.deepEqual(p.allowedMentions.parse,[]);assert(!json.includes('accent_color'));assert(!json.includes('attachment://'));assert(json.includes('<@'+id(1)+'>'));assert(!json.includes('<@'+id(11)+'>'));assert(json.includes('10 msgs | 2 tickets | 3 punições'));assert(json.includes('#10'));assert(json.includes('10 minutos'));assert(isKnownPrefixCommand('.rank staff'));
 assert.deepEqual(staffRankRoleIds('<@&'+id(4)+'> '+id(5)),[id(4),id(5)]);assert.throws(()=>staffRankRoleIds('@everyone'));
});
test('message counts include only public noncommand human messages by configured staff',()=>{
 const role=id(4),guild={roles:{everyone:{}}};
 const base={guild,guildId:id(1),channelId:id(5),author:{bot:false},webhookId:null,system:false,type:MessageType.Default,content:'Olá',attachments:{size:0},member:{user:{bot:false},roles:{cache:new Map([[role,{}]])}},channel:{type:ChannelType.GuildText,permissionsFor:()=>({has:()=>true})}};
 const eligible=(m:object,blocked=false)=>staffRankMessageEligible(m as Message<true>,[role],()=>blocked);
 assert(eligible(base));assert(!eligible({...base,content:'.ban x'}));assert(!eligible({...base,author:{bot:true}}));assert(!eligible({...base,member:null}));assert(!eligible({...base,channel:{...base.channel,permissionsFor:()=>({has:()=>false})}}));assert(!eligible(base,true));
});

test('unchanged ranking ignores server component IDs, but detects changed content and layout',()=>{
 const a=[{type:17,components:[{type:10,content:'A'},{type:14,divider:true,spacing:1}]}];
 const b=[{id:1,components:[{content:'A',type:10,id:2},{id:3,spacing:1,divider:true,type:14}],type:17}];
 assert(sameRankComponents(a,b));
 assert(!sameRankComponents(a,[{type:17,components:[{type:10,content:'B'}]}]));
 assert(!sameRankComponents(a,[{type:17,components:[{type:10,content:'A'}]}]));
});
