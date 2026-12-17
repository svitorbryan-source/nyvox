import {test} from 'node:test';
import assert from 'node:assert/strict';
import {authorizePanelPublication} from '../src/owners.ts';
import {PUBLIC_CATEGORIES} from '../src/help.ts';
import {panelArtwork} from '../src/panel-style.ts';
const env={NYVOX_OWNER_HZ_ID:'100000000000000001',NYVOX_OWNER_JK_ID:'100000000000000002',NYVOX_OWNER_K4_ID:'100000000000000003'};
test('somente donos cadastrados com permissão publicam painéis',()=>{for(const id of Object.values(env))assert.doesNotThrow(()=>authorizePanelPublication(id,true,false,env));assert.throws(()=>authorizePanelPublication('100000000000000004',true,false,env));assert.throws(()=>authorizePanelPublication(env.NYVOX_OWNER_HZ_ID,false,false,env));});
test('comandos de publicação ficam fora da ajuda pública',()=>{assert(!PUBLIC_CATEGORIES.flatMap(c=>c.items).some(([n])=>['microbit','criarservidor','automation','cloud','rich','appbuilder','changeatualizar'].includes(n)));});
test('Server Builder não carrega arte padrão',()=>{assert.equal(panelArtwork('server'),undefined);});
