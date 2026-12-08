import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Economy} from '../src/economy.ts';
import {Giveaways} from '../src/giveaways.ts';
import {parsePrefix} from '../src/prefix.ts';
import {definitions} from '../src/commands.ts';
import {CATEGORIES} from '../src/help.ts';
import {socialCommandName} from '../src/social.ts';
import {parseOffer} from '../src/promotions.ts';
import {challenge,move} from '../src/games.ts';
test('todos os comandos slash e prefixos sociais registrados e documentados',()=>{
 const names=definitions.map(d=>d.toJSON().name);
 assert.equal(names.length,100);assert.equal(new Set(names).size,names.length);
 const social=CATEGORIES.find(c=>c.id==='comunidade')!.items.map(i=>i[0]);
 assert.equal(social.length,10);
 for(const n of social){assert(socialCommandName('.'+n),n);assert(!names.includes(n),n);}
 assert.deepEqual([...names,...social].sort(),CATEGORIES.flatMap(c=>c.items.map(i=>i[0])).sort());
});
test('prefixo novo e múltiplos vencedores',()=>{assert.deepEqual(parsePrefix('.ajuda'),{name:'ajuda'});assert.equal(parsePrefix('n.ajuda'),null);assert.deepEqual(parsePrefix('.sorteio 2h 3v Badge'),{name:'sorteio',time:'2h',prize:'Badge',winners:3});});
test('banco atômico, missão e XP limitado',()=>{const db=new Economy(':memory:');try{db.daily('g','u');db.bankMove('g','u',70,true,'1');assert.equal(db.profile('g','u').balance,30);assert.equal(db.progress('g','u').bank,70);assert.throws(()=>db.bankMove('g','u',70,true,'1'));db.bankMove('g','u',20,false,'2');assert.equal(db.profile('g','u').balance,50);const start=Date.parse('2026-12-01T12:00:00Z');for(let n=0;n<5;n++)assert.equal(db.activity('g','u',start+n*60000),true);assert.equal(db.activity('g','u',start+240001),false);db.claimMission('g','u',start+300000);assert.equal(db.profile('g','u').balance,125);assert.throws(()=>db.claimMission('g','u',start+300000));}finally{db.close();}});
test('sorteio com vencedores únicos, encerramento e novo vencedor',()=>{const gw=new Giveaways(':memory:');try{gw.createAt('g','c','host','x','Badge',60000,0,2);for(const u of ['a','b','c'])gw.join('g','x',u,1);gw.endEarly('g','x',10);gw.finish('g','x',10);const first=gw.winners('g','x');assert.equal(first.length,2);gw.announced('x');const replacement=gw.reroll('g','x');assert(!first.includes(replacement));assert.equal(gw.winners('g','x').length,2);assert.throws(()=>gw.reroll('g','x'));}finally{gw.close();}});
test('somente links oficiais',()=>{assert.equal(parseOffer('https://store.epicgames.com/pt-BR/free-games Jogo').text,'Jogo');assert.throws(()=>parseOffer('https://store.epicgames.com.evil.example Oferta'));assert.throws(()=>parseOffer('http://discord.com Oferta'));});
test('jogo da velha respeita turnos',()=>{challenge('g','a','b');assert.throws(()=>move('g','a',1));move('g','b',1);move('g','a',4);move('g','b',2);move('g','a',5);assert.match(move('g','b',3),/Vencedor/);});
