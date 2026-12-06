import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {MessageFlags} from 'discord.js';
import {CommunityStore,parseSchedule,dueSlot,projectURL,projectCategory,cleanText,quizFor,KINDS} from '../src/community-store.ts';
import {communityPanel,communityModal,communityPost,communityCommandKind} from '../src/community.ts';
import {Economy} from '../src/economy.ts';
import {isKnownPrefixCommand} from '../src/command-cleanup.ts';
const g='111111111111111111',other='222222222222222222',channel='333333333333333333',message='444444444444444444',u='555555555555555555',v='666666666666666666';
const now=Date.parse('2026-12-05T22:00:00Z');
test('community panels use the three exact uploaded assets and Components V2',()=>{
 const expected=['df12fd0090b7f66a1490def193eccb2a18a5949f','9686793633b0e6b7826435467f68097a8b552862','57cae8ffa1d51d8c01d6b6b50e797084892c6ae0'];
 for(const [i,kind] of KINDS.entries()){
  const p=communityPanel(kind);assert.equal(p.flags,MessageFlags.IsComponentsV2);assert.equal(p.files.length,1);
  const file=p.files[0].attachment;assert.equal(createHash('sha1').update('blob '+file.length+'\0').update(file).digest('hex'),expected[i]);
  assert(JSON.stringify(p.components.map(x=>x.toJSON())).includes('nyvox:community:'));
  assert(isKnownPrefixCommand('.'+kind));assert.equal(communityCommandKind('.'+kind),kind);
 }
 assert.equal(communityModal('showcase',u,message).toJSON().components.length,5);
 assert.equal(communityModal('sugestoes',u,message).toJSON().components.length,2);
});
test('submission validates category and links',()=>{
 assert.equal(projectCategory('site'),'Site');assert.throws(()=>projectCategory('invalid'));
 assert.throws(()=>projectURL('javascript:alert(1)'));assert.throws(()=>projectURL('https://user:password@example.org/'));
 assert.throws(()=>projectURL('https://example.org/image.png',true));assert.equal(projectURL('https://cdn.discordapp.com/attachments/'+g+'/'+channel+'/foto.png',true),'https://cdn.discordapp.com/attachments/'+g+'/'+channel+'/foto.png');
 assert.throws(()=>cleanText('sk-abcdefghijklmnopqrstuvwxyz',100));assert.equal(cleanText(' Teste ',20),'Teste');
});
test('showcase likes, suggestion votes and staff decisions preserve guild isolation',()=>{
 const s=new CommunityStore(':memory:');try{
  s.setPanel(g,'showcase',channel,message);assert.equal(s.panel(g,'showcase')?.message,message);assert.equal(s.panel(other,'showcase'),undefined);
  const p=s.submit(g,channel,'showcase',u,'Projeto','Descrição','Site','https://example.org','',now);
  assert.throws(()=>s.vote(g,p.id,v,1));s.posted(g,p.id,message);
  assert.throws(()=>s.submit(g,channel,'showcase',u,'Duplicado','Texto','Site','','',now+1));
  assert.throws(()=>s.vote(other,p.id,v,1));assert.throws(()=>s.vote(g,p.id,u,1));
  assert.equal(s.vote(g,p.id,v,1),'Curtida registrada.');assert.equal(s.counts(p.id).up,1);
  s.vote(g,p.id,v,1);assert.equal(s.counts(p.id).up,0);
  assert.throws(()=>s.vote(g,p.id,v,-1));s.decide(g,p.id,'removed');assert.throws(()=>s.vote(g,p.id,v,1));
  const q=s.submit(g,channel,'sugestoes',u,'Ideia','Texto','','','',now);s.posted(g,q.id,message);
  s.vote(g,q.id,u,1);s.vote(g,q.id,v,-1);assert.deepEqual(s.counts(q.id),{up:1,down:1,total:2});
  s.vote(g,q.id,v,1);assert.deepEqual(s.counts(q.id),{up:2,down:0,total:2});s.decide(g,q.id,'approved');assert.throws(()=>s.decide(g,q.id,'rejected'));assert.throws(()=>s.vote(g,q.id,v,-1));
  const view=JSON.stringify(communityPost(s.get(g,q.id)!,s.counts(q.id)).components.map(c=>c.toJSON()));assert(view.includes('Aprovada'));assert(!view.includes('nyvox:community:up'));
 }finally{s.close();}
});
test('daily and weekly scheduling is opt-in, Brasília timezone, one reservation per date',()=>{
 const s=new CommunityStore(':memory:');try{
  assert.deepEqual(s.schedules(),[]);s.setPanel(g,'eventos',channel,message);
  const daily=parseSchedule('diario',['19:00']),weekly=parseSchedule('semanal',['sab','19:00']);
  assert.throws(()=>parseSchedule('diario',['25:00']));assert.throws(()=>parseSchedule('semanal',['x','19:00']));
  s.schedule(g,'diario',daily.minute,daily.weekday);s.schedule(g,'semanal',weekly.minute,weekly.weekday);assert.equal(s.schedules(g).length,2);
  for(const schedule of s.schedules(g)){const slot=dueSlot(schedule,now);assert(slot);assert.equal(dueSlot(schedule,now-60000),null);assert.equal(dueSlot(schedule,now+900000),null);
   const p=s.reserve(schedule,slot,now)!;assert.equal(p.id,s.reserve(schedule,slot,now+1000)?.id);assert.equal(p.expires,now+3600000);
   s.posted(g,p.id,message);assert.equal(s.active(g,now).some(x=>x.id===p.id),true);
   const correct=quizFor(slot,schedule.cadence).answer;assert.equal(s.answer(g,p.id,u,correct,now).correct,true);assert.equal(s.answer(g,p.id,u,correct,now).repeat,true);
   assert.throws(()=>s.answer(g,p.id,u,(correct+1)%4,now));assert.throws(()=>s.answer(other,p.id,u,correct,now));
   assert.equal(s.counts(p.id).total,1);assert.throws(()=>s.answer(g,p.id,v,correct,p.expires));
   s.closeEvent(g,p.id);assert.equal(s.active(g,now).some(x=>x.id===p.id),false);
  }
  s.disable(g);assert.equal(s.schedules(g).length,0);
 }finally{s.close();}
});
test('virtual event rewards are idempotent and isolated by event, member and server',()=>{
 const db=new Economy(':memory:');try{
  const id='0123456789abcdef';assert.equal(db.communityReward(g,u,id,25),true);assert.equal(db.communityReward(g,u,id,25),false);assert.equal(db.profile(g,u).balance,25);
  assert.equal(db.communityReward(g,v,id,25),true);assert.equal(db.communityReward(other,u,id,25),true);assert.equal(db.profile(other,u).balance,25);
  assert.throws(()=>db.communityReward(g,u,id,101));assert.throws(()=>db.communityReward(g,u,'bad',1));
 }finally{db.close();}
});
