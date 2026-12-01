import {test} from 'node:test';
import assert from 'node:assert/strict';
import {endTime} from '../src/schedule.ts';
import {parsePrefix} from '../src/prefix.ts';
import {Giveaways} from '../src/giveaways.ts';
test('duração e horário de Brasília',()=>{
 const now=Date.parse('2026-12-01T21:15:30Z');
 assert.equal(endTime('21:30',now),Date.parse('2026-12-02T00:30:00Z'));
 assert.equal(endTime('18:00',now),Date.parse('2026-12-02T21:00:00Z'));
 assert.equal(endTime('2h',now),now+7200000);
 assert.equal(endTime('30m',now),now+1800000);
 for(const x of ['0','8d','25:00','10:61','abc'])assert.throws(()=>endTime(x,now));
 assert.deepEqual(parsePrefix('n.sorteio 21:30 Badge Especial'),{name:'sorteio',time:'21:30',prize:'Badge Especial'});
 assert.deepEqual(parsePrefix('n.sorteios'),{name:'sorteios'});
});
test('sorteios ativos e associação da mensagem',()=>{
 const db=new Giveaways(':memory:');try{
 const row=db.createAt('g','c','h','id','Prêmio',60000,0);
 assert.equal(row.ends_at,60000);
 db.attach('id','msg');assert.equal(db.post('id'),'msg');
 assert.equal(db.active('g',1).length,1);assert.equal(db.active('outro',1).length,0);
 assert.equal(db.active('g',60000).length,0);
 assert.throws(()=>db.createAt('g','c','h','x','prêmio',0,0));
 }finally{db.close();}
});
