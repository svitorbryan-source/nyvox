import {test} from 'node:test';
import assert from 'node:assert/strict';
import {embed,brandedPayload,giveawayView,giveawayButton} from '../src/views.ts';
test('banner local precede a mensagem e texto funciona sem anexos',()=>{
  for(const kind of ['geral','recado','sorteio'] as const){
    const e=embed('Título','Mensagem real',kind);
    const p=brandedPayload(e);
    assert.equal(p.embeds.length,2);
    assert([kind+'-nyvox.png',kind+'-nyvox.jpg'].includes(p.files[0].name));
    assert.equal(p.embeds[0].toJSON().image?.url,'attachment://'+p.files[0].name);
    assert.equal(p.embeds[1].toJSON().description,'Mensagem real');
    if(p.files[0].name.endsWith('.png'))assert.deepEqual([...p.files[0].attachment.subarray(0,8)],[137,80,78,71,13,10,26,10]);
    else assert.deepEqual([...p.files[0].attachment.subarray(0,2)],[255,216]);
    assert.equal(brandedPayload(e,false).files.length,0);
    assert.equal(brandedPayload(e,false).embeds.length,1);
  }
});
test('sorteio com título, data e botão reais',()=>{
 const e=giveawayView({id:'123',guild_id:'g',channel_id:'c',host_id:'u',prize:'Badge',ends_at:60000,closed:0,winner:null,announced:0,next_attempt:0});
 assert(['sorteio-nyvox.png','sorteio-nyvox.jpg'].includes(brandedPayload(e).files[0].name));
 assert.equal(e.toJSON().description,'Inscrições abertas. Boa sorte a todos!');
 assert.equal(giveawayButton('123').toJSON().components[0].type,2);
});
