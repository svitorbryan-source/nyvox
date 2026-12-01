import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePrefix } from '../src/prefix.ts';
const id='1576487031931015321';
test('prefixo n. e comandos sem argumentos',()=>{
  assert.deepEqual(parsePrefix('n.ajuda'),{name:'ajuda'});
  assert.deepEqual(parsePrefix('N.DAILY'),{name:'daily'});
  assert.equal(parsePrefix('!daily'),null);
  assert.equal(parsePrefix('?daily'),null);
  assert.equal(parsePrefix('texto n.daily'),null);
  assert.equal(parsePrefix('n.desconhecido'),null);
  assert.throws(()=>parsePrefix('n.daily extra'));
});
test('mencao e transferencia validada',()=>{
  assert.deepEqual(parsePrefix('n.pagar <@'+id+'> 25'),{name:'pagar',targetId:id,amount:25});
  assert.deepEqual(parsePrefix('n.perfil <@!'+id+'>'),{name:'perfil',targetId:id});
  for(const amount of ['0','-1','1.5','1e3','1000000000001']) assert.throws(()=>parsePrefix('n.pagar <@'+id+'> '+amount));
  assert.throws(()=>parsePrefix('n.pagar usuario 10'));
});
test('itens e minigames',()=>{
  assert.deepEqual(parsePrefix('n.comprar ESTRELA'),{name:'comprar',item:'estrela'});
  assert.deepEqual(parsePrefix('n.jokenpo pedra'),{name:'jokenpo',play:'pedra'});
  assert.throws(()=>parsePrefix('n.jokenpo fogo'));
});
