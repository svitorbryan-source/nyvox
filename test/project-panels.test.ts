import {test} from 'node:test';
import assert from 'node:assert/strict';
import {microbitPanel,parseMicroProject} from '../src/microbit.ts';
import {parseGeneratedStructure,serverPanelPayload} from '../src/server-tools.ts';
import {panelArtwork} from '../src/panel-style.ts';
test('painéis com arte local e ações',()=>{for(const p of [microbitPanel(),serverPanelPayload()]){assert.equal(p.files.length,1);assert.equal(p.components.length,1);assert(JSON.stringify(p.components[0].toJSON()).includes('nyvox:'));}for(const p of ['geral','ticket','changelog','recado','sorteio','microbit'] as const){const f=panelArtwork(p);assert(f);assert.deepEqual([...f.attachment.subarray(0,8)],[137,80,78,71,13,10,26,10]);}assert.equal(microbitPanel(false).files.length,0);});
test('estrutura gerada só conserva campos permitidos',()=>{const s=parseGeneratedStructure({groups:[{name:'Jogos',channels:[{name:'Geral Chat',kind:'text'}]}],roles:[{name:'VIP',color:123,permissions:['Administrator']}]});assert.deepEqual(s,{groups:[{name:'Jogos',channels:[{name:'geral-chat',kind:'text'}]}],roles:[{name:'VIP',color:123}]});assert.throws(()=>parseGeneratedStructure({groups:[{name:'A',channels:[{name:'B',kind:'private'}]}],roles:[]}));});
test('microbit rejeita saída inválida',()=>{assert.throws(()=>parseMicroProject({code:42}));assert.equal(parseMicroProject({title:'LED',code:'basic.showIcon(IconNames.Heart)',explanation:'Mostra um coração.'}).title,'LED');});
