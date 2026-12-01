import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Economy, DAY, RuleError } from '../src/economy.ts';
import { Giveaways } from '../src/giveaways.ts';
import { parsePrefix } from '../src/prefix.ts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
test('recompensas adicionais independentes e sem alterar daily',()=>{
 const db=new Economy(':memory:');try{
 assert.equal(db.daily('g','u',0).ok,true);
 assert.equal(db.reward('g','u','trabalho',0).ok,true);
 assert.equal(db.reward('g','u','trabalho',1).ok,false);
 assert.equal(db.reward('g','u','semanal',0).ok,true);
 assert.equal(db.reward('g','u','semanal',DAY).ok,false);
 assert.equal(db.profile('g','u').balance,500);
 assert.equal(db.profile('h','u').balance,0);
 assert.equal(db.reward('g','u','trabalho',3600000).ok,true);
 }finally{db.close();}
});
test('sorteio gratuito, isolado, sem duplicatas e resultado persistente',()=>{
 const dir=mkdtempSync(join(tmpdir(),'nyvox-')); const path=join(dir,'db.sqlite');
 let db=new Giveaways(path);try{
 db.create('g','c','host','1','Prêmio',1,0);
 assert.throws(()=>db.join('g','1','host',1),RuleError);
 assert.throws(()=>db.join('h','1','u',1),RuleError);
 assert.equal(db.join('g','1','u',1),1);
 assert.throws(()=>db.join('g','1','u',2),RuleError);
 assert.throws(()=>db.join('g','1','v',60000),RuleError);
 assert.equal(db.due(59999).length,0);
 assert.equal(db.finish('g','1',60000).winner,'u');
 db.close();db=new Giveaways(path);
 assert.equal(db.finish('g','1',70000).winner,'u');
 assert.equal(db.due(70000).length,1);
 db.retry('1',70000);assert.equal(db.due(70001).length,0);
 db.announced('1');assert.equal(db.due(1000000).length,0);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
test('sorteio vazio e limites',()=>{
 const db=new Giveaways(':memory:');try{
 assert.throws(()=>db.create('g','c','h','x','p',0),RuleError);
 for(let i=0;i<5;i++)db.create('g','c','h',String(i),'p',1,0);
 assert.throws(()=>db.create('g','c','h','x','p',1,0),RuleError);
 assert.equal(db.finish('g','0',60000).winner,null);
 }finally{db.close();}
});
test('novos prefixos e validação',()=>{
 assert.deepEqual(parsePrefix('n.trabalho'),{name:'trabalho'});
 assert.deepEqual(parsePrefix('n.adivinhar 5'),{name:'adivinhar',amount:5});
 assert.deepEqual(parsePrefix('n.caraoucoroa cara'),{name:'caraoucoroa',play:'cara'});
 assert.deepEqual(parsePrefix('n.sorteio 10 Badge Especial'),{name:'sorteio',minutes:10,prize:'Badge Especial'});
 assert.throws(()=>parsePrefix('n.adivinhar 6'));assert.throws(()=>parsePrefix('n.sorteio 0 x'));
});
