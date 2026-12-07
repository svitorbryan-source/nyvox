import {test} from 'node:test';
import assert from 'node:assert/strict';
import {channelNotice} from '../src/moderation-extra.ts';
import {moderationNotice} from '../src/moderation.ts';
test('respostas de moderação curtas, com ação explícita e simulação identificada',()=>{
 assert.equal(channelNotice('lock'),'🔒 **Canal bloqueado.**');
 assert.equal(channelNotice('unlock'),'🔓 **Canal desbloqueado.**');
 assert.equal(channelNotice('hide'),'🙈 **Canal ocultado.**');
 assert.equal(channelNotice('unhide'),'👁️ **Visibilidade do canal restaurada.**');
 const id='123456789012345678';
 for(const action of ['ban','kick','warn','mute'] as const)assert(moderationNotice(action,id,'Spam','10m').includes('tomou '+action));
 assert(moderationNotice('fakeban',id,'Teste').includes('Simulação'));
});
