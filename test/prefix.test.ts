import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePrefix } from '../src/prefix.ts';
const id='1576487031931015321';
test('prefixo . e comandos sem argumentos',()=>{
  assert.deepEqual(parsePrefix('.ajuda'),{name:'ajuda'});
  assert.deepEqual(parsePrefix('.DAILY'),{name:'daily'});
  assert.equal(parsePrefix('!daily'),null);assert.equal(parsePrefix('n.daily'),null);
  assert.equal(parsePrefix('?daily'),null);
  assert.equal(parsePrefix('texto .daily'),null);
  assert.equal(parsePrefix('.desconhecido'),null);
  assert.throws(()=>parsePrefix('.daily extra'));
});
test('mencao e transferencia validada',()=>{
  assert.deepEqual(parsePrefix('.pagar <@'+id+'> 25'),{name:'pagar',targetId:id,amount:25});
  assert.deepEqual(parsePrefix('.perfil <@!'+id+'>'),{name:'perfil',targetId:id});
  for(const amount of ['0','-1','1.5','1e3','1000000000001']) assert.throws(()=>parsePrefix('.pagar <@'+id+'> '+amount));
  assert.throws(()=>parsePrefix('.pagar usuario 10'));
});
test('itens e minigames',()=>{
  assert.deepEqual(parsePrefix('.comprar ESTRELA'),{name:'comprar',item:'estrela'});
  assert.deepEqual(parsePrefix('.jokenpo pedra'),{name:'jokenpo',play:'pedra'});
  assert.throws(()=>parsePrefix('.jokenpo fogo'));
});
