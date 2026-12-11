import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SitesStore,sitesPayload,siteUpdatePayload,parseSites,siteUrl,isSitesChannel,PDTOOLS_URL} from '../src/sites.ts';
const serialize=(p:ReturnType<typeof sitesPayload>)=>JSON.stringify(p.components.map(x=>x.toJSON()));
test('painel neutro com BioX e PDTools disponíveis, Evolv em desenvolvimento',()=>{
 const p=sitesPayload('https://example.com/pdtools');const s=serialize(p);assert(s.includes('Acessar BioX'));assert(s.includes('Acessar PDTools'));assert(s.includes('Em desenvolvimento'));assert(!s.includes('Acessar Evolv'));assert.equal(p.components[0].toJSON().accent_color,undefined);assert(!serialize(sitesPayload(null)).includes('Acessar PDTools'));assert(!s.includes('PDFLIX'));
});
test('comandos de publicação e configuração preservam markdown e não inventam link',()=>{
 assert.deepEqual(parseSites('.sites'),{kind:'panel'});assert.deepEqual(parseSites('.sites link pdtools https://example.com'),{kind:'link',url:'https://example.com/'});
 assert.deepEqual(parseSites('.evolv **V2**\n- Novidades'),{kind:'update',site:'evolv',body:'**V2**\n- Novidades'});assert.equal(parseSites('.biox teste'),null);
 assert.throws(()=>parseSites('.pdtools'));assert.throws(()=>parseSites('.sites link pdtools http://example.com'));assert.throws(()=>siteUrl('https://user:pass@example.com'));
 assert(isSitesChannel('🌐・sites'));assert(!isSitesChannel('tickets'));assert(!serialize(siteUpdatePayload('evolv','teste',null)).includes('Acessar Evolv'));
});
test('SQLite guarda link e painel isolados por servidor',()=>{
 const store=new SitesStore(':memory:');try{store.link('a','https://example.com');store.panel('a','channel','msg');assert.deepEqual(store.get('a'),{pdtools:'https://example.com/',channel:'channel',message:'msg'});assert.deepEqual(store.get('b'),{pdtools:PDTOOLS_URL,channel:null,message:null});store.link('a','https://example.org');assert.equal(store.get('a').message,'msg');}finally{store.close();}
});

test('PDTools oficial aparece por padrão e persiste após fixar painel',()=>{const store=new SitesStore(':memory:');try{assert.equal(store.get('a').pdtools,PDTOOLS_URL);store.panel('a','channel','message');assert.equal(store.get('a').pdtools,PDTOOLS_URL);assert(serialize(sitesPayload(store.get('a').pdtools)).includes(PDTOOLS_URL));}finally{store.close();}});
