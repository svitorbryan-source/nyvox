import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SitesStore,sitesPayload,siteUpdatePayload,parseSites,siteUrl,isSitesChannel,PDTOOLS_URL,SON_BUTTON,sonDownloadPayload} from '../src/sites.ts';
const serialize=(p:Pick<ReturnType<typeof sitesPayload>,'components'>)=>JSON.stringify(p.components.map(x=>x.toJSON()));
test('painel neutro com BioX e PDTools disponíveis, Son com download interativo',()=>{
 const p=sitesPayload('https://example.com/pdtools');const s=serialize(p);assert(s.includes('Acessar BioX'));assert(s.includes('Acessar PDTools'));assert(s.includes('Son'));assert(s.includes(SON_BUTTON));assert(!s.includes('Evolv'));assert.equal(p.components[0].toJSON().accent_color,undefined);assert(!serialize(sitesPayload(null)).includes('Acessar PDTools'));assert(!s.includes('PDFLIX'));
});
test('comandos de publicação e configuração preservam markdown e não inventam link',()=>{
 assert.deepEqual(parseSites('.projetos'),{kind:'panel'});assert.deepEqual(parseSites('.sites link pdtools https://example.com'),{kind:'link',site:'pdtools',url:'https://example.com/'});
 assert.deepEqual(parseSites('.son **V2**\n- Novidades'),{kind:'update',site:'son',body:'**V2**\n- Novidades'});assert.equal(parseSites('.biox teste'),null);
 assert.throws(()=>parseSites('.pdtools'));assert.throws(()=>parseSites('.sites link pdtools http://example.com'));assert.throws(()=>siteUrl('https://user:pass@example.com'));
 assert(isSitesChannel('🌐・sites'));assert(!isSitesChannel('tickets'));assert(!serialize(siteUpdatePayload('son','teste',null)).includes('Acessar Evolv'));
});
test('SQLite guarda link e painel isolados por servidor',()=>{
 const store=new SitesStore(':memory:');try{store.link('a','https://example.com');store.panel('a','channel','msg');assert.deepEqual(store.get('a'),{pdtools:'https://example.com/',channel:'channel',message:'msg'});assert.deepEqual(store.get('b'),{pdtools:PDTOOLS_URL,channel:null,message:null});store.link('a','https://example.org');assert.equal(store.get('a').message,'msg');}finally{store.close();}
});

test('PDTools oficial aparece por padrão e persiste após fixar painel',()=>{const store=new SitesStore(':memory:');try{assert.equal(store.get('a').pdtools,PDTOOLS_URL);store.panel('a','channel','message');assert.equal(store.get('a').pdtools,PDTOOLS_URL);assert(serialize(sitesPayload(store.get('a').pdtools)).includes(PDTOOLS_URL));}finally{store.close();}});

test('download privado do Son sem link falso e configurável por servidor',()=>{
 const db=new SitesStore(':memory:');try{
  assert.equal(db.son('a'),null);
  const unavailable=sonDownloadPayload(null);assert(serialize(unavailable).includes('ainda não está disponível'));assert(!serialize(unavailable).includes('Fazer download'));assert.equal(unavailable.flags,64|32768);
  assert.deepEqual(parseSites('.projetos link son https://example.com/son.apk'),{kind:'link',site:'son',url:'https://example.com/son.apk'});
  db.sonLink('a','https://example.com/son.apk');assert.equal(db.son('b'),null);const available=serialize(sonDownloadPayload(db.son('a')));assert(available.includes('Fazer download'));assert(available.includes('https://example.com/son.apk'));assert.throws(()=>db.sonLink('a','http://example.com/son.apk'));
  assert(isSitesChannel('📁・projetos'));assert(serialize(siteUpdatePayload('son','Nova versão',null)).includes(SON_BUTTON));assert.equal(parseSites('.evolv teste'),null);
 }finally{db.close();}
});
