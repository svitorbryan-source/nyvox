import {test} from 'node:test';
import assert from 'node:assert/strict';
import {embed,brandedPayload,giveawayView,giveawayButton} from '../src/views.ts';
test('painéis e mensagens não recebem banner padrão',()=>{
  for(const kind of ['geral','recado','sorteio'] as const){
    const e=embed('Título','Mensagem real',kind);
    const p=brandedPayload(e);
    assert.equal(p.embeds.length,1);
    assert.equal(p.embeds[0].toJSON().description,'Mensagem real');
    assert.equal(p.files.length,0);
    assert.equal(brandedPayload(e,false).files.length,0);
  }
});
test('sorteio com título, data e botão reais',()=>{
 const e=giveawayView({id:'123',guild_id:'g',channel_id:'c',host_id:'u',prize:'Badge',ends_at:60000,closed:0,winner:null,announced:0,next_attempt:0});
 assert.equal(brandedPayload(e).files.length,0);
 assert.equal(e.toJSON().description,'Inscrições abertas. Boa sorte a todos!');
 assert.equal(giveawayButton('123').toJSON().components[0].type,2);
});
