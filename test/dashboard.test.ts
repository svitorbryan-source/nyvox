import {test} from 'node:test';import assert from 'node:assert/strict';import {Economy} from '../src/economy.ts';import {dashboardUrl,dashboardOwner,dashboardPanel} from '../src/dashboard.ts';import {parsePrefix} from '../src/prefix.ts';
test('dashboard inclui somente dados de consulta do membro e servidor solicitados',()=>{
 const db=new Economy(':memory:');try{
  db.daily('a','u',0);db.daily('b','v',0);db.bankMove('a','u',25,true,'op');
  const url=new URL(dashboardUrl(db,'a','u','teste',100000));
  assert.equal(url.origin,'https://nyvox-dashboard.vercel.app');
  assert.equal(url.search,'');
  const p=JSON.parse(Buffer.from(url.hash.slice(4),'base64url').toString());
  assert.equal(p.w,75);assert.equal(p.b,25);assert.equal(p.p,'teste');assert.equal(p.t,100);
  assert.deepEqual(Object.keys(p).sort(),['b','d','n','p','r','t','v','w','x']);
  assert.equal(JSON.parse(Buffer.from(new URL(dashboardUrl(db,'b','u')).hash.slice(4),'base64url').toString()).w,0);
 }finally{db.close();}
});
test('dashboard botão pertence ao autor',()=>{
 const a='111111111111111111',b='222222222222222222';
 assert.doesNotThrow(()=>dashboardOwner('nyvox:dashboard:'+a,a));
 assert.throws(()=>dashboardOwner('nyvox:dashboard:'+a,b));
 assert.equal(dashboardPanel(a).row.toJSON().components.length,1);
 assert.deepEqual(parsePrefix('.dashboard'),{name:'dashboard'});
});
