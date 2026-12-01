import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parsePrefix} from '../src/prefix.ts';
import {termsView} from '../src/terms.ts';
test('termos públicos e notificações documentados',()=>{
 assert.deepEqual(parsePrefix('.termo'),{name:'termo'});
 assert.deepEqual(parsePrefix('.notificacoes'),{name:'notificacoes'});
 assert.throws(()=>parsePrefix('.termo extra'));
 const data=termsView().toJSON();
 assert.equal(data.fields?.length,7);
 assert.match(JSON.stringify(data),/Termos e regras do servidor/);
 assert.match(JSON.stringify(data),/Convivência|convivência/);
 assert.doesNotMatch(JSON.stringify(data),/Economia virtual/);
 assert.match(JSON.stringify(data),/discord.com\/terms/);
});
