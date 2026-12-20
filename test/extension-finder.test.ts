import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assessExtension} from '../src/extension-finder.ts';

const recent=new Date().toISOString();
const base={
  full_name:'nyvox/example-extension',
  html_url:'https://github.com/nyvox/example-extension',
  description:'A Discord bot extension.',
  stargazers_count:100,
  forks_count:10,
  archived:false,
  disabled:false,
  fork:false,
  pushed_at:recent,
  license:{spdx_id:'MIT',name:'MIT License'},
  default_branch:'main',
};

test('Extension Finder classifica metadados sem alertas óbvios',()=>{
  const result=assessExtension(base);
  assert.equal(result.label,'Metadados sem alertas óbvios');
  assert.deepEqual(result.notes,[]);
});

test('Extension Finder sinaliza repositório arquivado, sem licença e desatualizado',()=>{
  const result=assessExtension({...base,archived:true,license:null,pushed_at:'2020-01-01T00:00:00Z',stargazers_count:0});
  assert.equal(result.label,'Atenção: vários sinais de risco');
  assert(result.notes.length>=4);
});

test('Extension Finder não trata popularidade como garantia de segurança',()=>{
  const result=assessExtension({...base,stargazers_count:100000});
  assert.equal(result.label,'Metadados sem alertas óbvios');
  assert.deepEqual(result.notes,[]);
});
