import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Economy, DAY, RuleError } from '../src/economy.ts';
function withDb(fn:(db:Economy)=>void){const db=new Economy(':memory:');try{fn(db);}finally{db.close();}}
test('daily: cooldown e isolamento de servidor',()=>withDb(db=>{assert.equal(db.daily('a','u',0).ok,true);assert.equal(db.daily('a','u',DAY-1).ok,false);assert.equal(db.daily('a','u',DAY).ok,true);assert.equal(db.profile('a','u').balance,200);assert.equal(db.profile('b','u').balance,0);assert.equal(db.daily('b','u',0).ok,true);}));
test('transferência atômica e idempotente',()=>withDb(db=>{db.daily('g','a');db.transfer('g','a','b',40,'1');assert.equal(db.profile('g','a').balance,60);assert.equal(db.profile('g','b').balance,40);assert.throws(()=>db.transfer('g','a','b',40,'1'),RuleError);assert.throws(()=>db.transfer('g','a','b',70,'2'),RuleError);assert.equal(db.profile('g','a').balance,60);db.transfer('g','a','b',10,'2');assert.equal(db.profile('g','b').balance,50);}));
test('rejeita auto-transferência e valores inválidos',()=>withDb(db=>{for(const n of [0,-1,0.5,NaN,Infinity])assert.throws(()=>db.transfer('g','a','b',n,'x'),RuleError);assert.throws(()=>db.transfer('g','a','a',1,'x'),RuleError);}));
test('loja não duplica item nem debita compra inválida',()=>withDb(db=>{assert.throws(()=>db.buy('g','a','estrela','x'),RuleError);for(let j=0;j<3;j++)db.daily('g','a',j*DAY);db.buy('g','a','estrela','x');assert.equal(db.profile('g','a').balance,50);assert.deepEqual(db.inventory('g','a'),['estrela']);assert.throws(()=>db.buy('g','a','estrela','y'),RuleError);assert.equal(db.profile('g','a').balance,50);assert.equal(db.profile('g','a').badge,'estrela');assert.throws(()=>db.equip('g','a','raio'),RuleError);db.equip('g','a','estrela');}));
test('ranking ordenado por saldo e isolado por servidor',()=>withDb(db=>{db.daily('g','a',0);db.daily('g','b',0);db.daily('g','b',DAY);db.daily('outro','c');assert.deepEqual(db.ranking('g').map(x=>({...x})),[{user_id:'b',balance:200},{user_id:'a',balance:100}]);}));

test('activity atomic update preserves cooldown, daily cap, claimed mission, bio and guild isolation',()=>withDb(db=>{
 const start=10800000+DAY;
 db.setBio('g','u','bio');
 assert.equal(db.activity('g','u',start),true);
 assert.equal(db.activity('g','u',start+59999),false);
 for(let j=1;j<5;j++)assert.equal(db.activity('g','u',start+j*60000),true);
 db.claimMission('g','u',start+4*60000);
 for(let j=5;j<20;j++)assert.equal(db.activity('g','u',start+j*60000),true);
 assert.equal(db.activity('g','u',start+20*60000),false);
 assert.deepEqual(db.mission('g','u',start),{count:20,claimed:true});
 assert.equal(db.progress('g','u').xp,200);assert.equal(db.progress('g','u').bio,'bio');
 assert.equal(db.activity('other','u',start),true);
 assert.equal(db.activity('g','u',start+DAY),true);
 assert.deepEqual(db.mission('g','u',start+DAY),{count:1,claimed:false});
 assert.equal(db.progress('g','u').xp,210);
}));
