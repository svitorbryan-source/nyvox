import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ownerFor,authorizeNotice,authorizeGiveaway} from '../src/owners.ts';
import {parsePrefix} from '../src/prefix.ts';
import {Economy,DAY} from '../src/economy.ts';
import {CATEGORIES,normalizeCategory} from '../src/help.ts';
const hz='111111111111111111',jk='222222222222222222',k4='333333333333333333',g='444444444444444444';
const env={NYVOX_OWNER_HZ_ID:hz,NYVOX_OWNER_JK_ID:jk,NYVOX_OWNER_K4_ID:k4,DISCORD_GUILD_ID:g};
test('recados: somente IDs autorizados e servidor oficial',()=>{
  for(const id of [hz,jk,k4])assert.equal(authorizeNotice(id,g,'Olá!',env).body,'Olá!');
  assert.equal(ownerFor(hz,env)?.name,'Hz');
  assert.throws(()=>authorizeNotice('555555555555555555',g,'x',env));
  assert.throws(()=>authorizeNotice(hz,'outro','x',env));
  assert.throws(()=>authorizeNotice(hz,g,'x',{}));
  assert.throws(()=>authorizeNotice(hz,g,'x',{...env,NYVOX_OWNER_JK_ID:hz}));
  assert.throws(()=>authorizeNotice(hz,g,' '.repeat(10),env));
  assert.throws(()=>authorizeNotice(hz,g,'x'.repeat(1501),env));
});
test('prefixos novos e recado preserva maiúsculas e linhas',()=>{
  assert.deepEqual(parsePrefix('n.ajuda economia'),{name:'ajuda',category:'economia'});
  assert.deepEqual(parsePrefix('n.donos'),{name:'donos'});
  assert.deepEqual(parsePrefix('n.RECADO Olá!\nTudo certo?'),{name:'recado',message:'Olá!\nTudo certo?'});
  assert.throws(()=>parsePrefix('n.recado'));
  assert.equal(normalizeCategory('Diversão'),'diversao');
  const names=CATEGORIES.flatMap(c=>c.items.map(i=>i[0]));
  assert.equal(names.length,23);assert.equal(new Set(names).size,23);
});
test('posição no ranking usa desempate e isolamento',()=>{
  const db=new Economy(':memory:');try{
    db.daily('g','b',0);db.daily('g','a',0);db.daily('g','c',0);db.daily('g','c',DAY);
    assert.equal(db.position('g','c'),1);assert.equal(db.position('g','a'),2);
    assert.equal(db.position('g','b'),3);assert.equal(db.position('outro','c'),null);
  }finally{db.close();}
});

test('criação de sorteios exclusiva dos três IDs autorizados',()=>{
  for(const id of [hz,jk,k4])assert.equal(authorizeGiveaway(id,env).key,ownerFor(id,env)?.key);
  assert.throws(()=>authorizeGiveaway('555555555555555555',env));
  assert.throws(()=>authorizeGiveaway(hz,{}));
  assert.throws(()=>authorizeGiveaway(hz,{...env,NYVOX_OWNER_JK_ID:hz}));
});
