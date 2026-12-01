import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parsePrefix} from '../src/prefix.ts';
import {termsView} from '../src/terms.ts';
test('termos oficiais do Discord e notificações',()=>{
 assert.deepEqual(parsePrefix('.termo'),{name:'termo'});
 assert.deepEqual(parsePrefix('.notificacoes'),{name:'notificacoes'});
 assert.throws(()=>parsePrefix('.termo extra'));
 const data=termsView().toJSON();
 assert.equal(data.title,'📜 Termos e políticas do Discord');
 assert.equal(data.fields?.length,3);
 for(const path of ['terms','guidelines','privacy'])assert.ok(data.fields?.some(field=>field.value.includes('https://discord.com/'+path)));
 assert.doesNotMatch(JSON.stringify(data),/Economia virtual|Organização dos canais/);
});
