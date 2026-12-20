import {test} from 'node:test';
import assert from 'node:assert/strict';
import {automationPanel} from '../src/automation.ts';

test('Automation Builder usa Components V2 e oferece três ações',()=>{
 const panel=automationPanel();
 assert.equal(panel.files.length,0);
 assert.equal(panel.flags,32768);
 const json=JSON.stringify(panel.components.map(x=>x.toJSON()));
 for(const action of ['create','list','examples'])assert(json.includes('nyvox:automation:'+action));
 assert(json.includes('sem IA'));
 assert(json.includes('membro entrou'));
 assert(json.includes('palavra-chave'));
 assert.equal(automationPanel(false).files.length,0);
});
test('Automation Builder não expõe gerador de projetos ou IA',()=>{
 const panel=automationPanel();
 const json=JSON.stringify(panel.components.map(x=>x.toJSON()));
 for(const forbidden of ['Groq','projectJSON','Criar projeto','Website','Roblox Studio'])assert(!json.includes(forbidden));
});
