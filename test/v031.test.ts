import {test} from 'node:test';
import assert from 'node:assert/strict';
import {authorizeSay} from '../src/owners.ts';
import {parsePrefix} from '../src/prefix.ts';
import {Giveaways} from '../src/giveaways.ts';
import {managementMenu,confirmManagement} from '../src/management.ts';
const a='111111111111111111',b='222222222222222222',c='333333333333333333',g='444444444444444444';
const env={NYVOX_OWNER_HZ_ID:a,NYVOX_OWNER_JK_ID:b,NYVOX_OWNER_K4_ID:c,DISCORD_GUILD_ID:g};
test('say é exclusivo da equipe e preserva texto',()=>{
  for(const id of [a,b,c])assert.equal(authorizeSay(id,'Olá!\nTudo bem?',env),'Olá!\nTudo bem?');
  assert.throws(()=>authorizeSay('555555555555555555','Oi',env));
  assert.equal(authorizeSay(a,'Oi',{...env,DISCORD_GUILD_ID:undefined}),'Oi');
  assert.throws(()=>authorizeSay(a,'Oi',{...env,NYVOX_OWNER_JK_ID:a}));
  assert.throws(()=>authorizeSay(a,'',env));
  assert.throws(()=>authorizeSay(a,'x'.repeat(1801),env));
  assert.deepEqual(parsePrefix('.SAY Oi!\nTudo bem?'),{name:'say',message:'Oi!\nTudo bem?'});
  assert.throws(()=>parsePrefix('.say'));
});
test('menus de sorteios respeitam escopo e exigem confirmação',()=>{
 const db=new Giveaways(':memory:');try{
  const id='123456789012345678';const row=db.createAt(g,'c',a,id,'Badge',60000,0);
  assert.deepEqual(parsePrefix('.encerrar'),{name:'encerrar'});
  assert.deepEqual(parsePrefix('.resortear'),{name:'resortear'});
  assert.equal(managementMenu('encerrar',a,[row]).toJSON().components[0].custom_id,'nyvox:manage:encerrar:'+a);
  assert.equal(confirmManagement('encerrar',a,id).toJSON().components.length,2);
  db.join(g,id,b,1);db.join(g,id,c,2);db.finish(g,id,60000);db.announced(id);
  assert.equal(db.rerollable(g).length,1);assert.equal(db.rerollable('outro').length,0);
  db.reroll(g,id);assert.equal(db.rerollable(g).length,0);
 }finally{db.close();}
});
