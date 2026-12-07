import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RULES,rulesPanel,isRulesGif,recruitmentPanel,recruitmentModal} from '../src/server-panels.ts';
import {isKnownPrefixCommand} from '../src/command-cleanup.ts';
test('regras preservam nove tópicos e GIF como anexo sem conversão',()=>{
 const gif=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64');
 assert(isRulesGif(gif));assert(!isRulesGif(Buffer.from('invalid')));
 const p=rulesPanel(gif);assert.equal(RULES.length,9);assert.equal(p.files[0].name,'regras-veroxa.gif');assert.equal(p.files[0].attachment,gif);
 const s=JSON.stringify(p.components[0].toJSON());assert(s.includes('attachment://regras-veroxa.gif'));assert(s.includes('sem apelação'));assert.equal(rulesPanel().files.length,0);
 assert(isKnownPrefixCommand('.regras'));
});
test('vagas usa destino privado configurado e modal sem dados pessoais',()=>{
 const id='123456789012345678',panel='223456789012345678';
 const p=recruitmentPanel(id),s=JSON.stringify(p.components[0].toJSON());assert(s.includes('nyvox:recruit:open:'+id));assert(s.includes('não garante aprovação'));
 const m=recruitmentModal(id,panel).toJSON();assert.equal(m.custom_id,'nyvox:recruit:submit:'+id+':'+panel);assert.equal(m.components.length,4);
 assert(isKnownPrefixCommand('.vagas #canal'));
});
