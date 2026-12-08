import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AuditLogEvent} from 'discord.js';
import {GuardStore,BurstWindow,destructiveAction,guardPanel,canManageGuard} from '../src/guard.ts';
test('guard defaults off, isolates guilds, preserves switches on channel change',()=>{
 const s=new GuardStore(':memory:');try{s.configure('g','c');assert.deepEqual({...s.get('g')},{guild:'g',channel:'c',raid:0,nuke:0,young:0,spam:0,links:0});s.toggle('g','raid',true);s.configure('g','new');assert.equal(s.get('g')?.raid,1);assert.equal(s.get('other'),undefined);assert.throws(()=>s.toggle('other','raid',true));assert(s.hold('g',1,100));assert(!s.hold('g',2,200));assert.equal(s.lock('g')?.previous,1);s.release('g');assert.equal(s.locks().length,0);}finally{s.close();}
});
test('burst detects only events inside window and separates actors',()=>{const b=new BurstWindow();assert(!b.hit('a',3,1000));assert(!b.hit('b',3,1100));assert(!b.hit('a',3,1200));assert(b.hit('a',3,1300));assert(!b.hit('b',3,22000));assert(destructiveAction(AuditLogEvent.ChannelDelete));assert(!destructiveAction(AuditLogEvent.ChannelCreate));});
test('backup latest is isolated and panel uses components without mentions',()=>{const s=new GuardStore(':memory:');try{for(let i=0;i<4;i++)s.save('a',String(i),i);s.save('b','other');assert.equal(s.latest('a')?.body,'3');assert.equal(s.latest('b')?.body,'other');assert.throws(()=>s.save('a','x'.repeat(1000001)));assert.deepEqual(guardPanel('Title','body').allowedMentions.parse,[]);}finally{s.close();}});

test('spam and links switches are independent and persist per guild',()=>{const s=new GuardStore(':memory:');try{s.configure('a','c');s.configure('b','d');s.toggle('a','spam',true);s.toggle('b','links',true);assert.equal(s.get('a')?.spam,1);assert.equal(s.get('a')?.links,0);assert.equal(s.get('b')?.links,1);assert.equal(s.get('b')?.spam,0);s.toggle('a','spam',false);assert.equal(s.get('a')?.spam,0);}finally{s.close();}});

test('guard access: current guild owner or registered Nyvox owner with Administrator only',()=>{assert(canManageGuard('owner','owner',false,false));assert(canManageGuard('owner','hz',true,true));assert(!canManageGuard('owner','hz',true,false));assert(!canManageGuard('owner','stranger',false,true));assert(!canManageGuard('owner','stranger',false,false));});
