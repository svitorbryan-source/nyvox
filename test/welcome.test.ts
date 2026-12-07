import {test} from 'node:test';
import assert from 'node:assert/strict';
import {WelcomeStore,welcomeView,parseWelcome} from '../src/welcome.ts';
import {isKnownPrefixCommand} from '../src/command-cleanup.ts';
test('boas-vindas com texto solicitado, foto, contador e canal de regras',()=>{
 const e=welcomeView({id:'123456789012345678',name:'hz',avatar:'https://cdn.discordapp.com/embed/avatars/0.png',count:27},'223456789012345678',1000).toJSON();
 assert.equal(e.description,'**👋 Bem-vindo(a) ao Vexora, <@123456789012345678>!**\n\nQue bom ter você aqui, hz.\nMembro nº 27\n\n📜 Leia as regras em <#223456789012345678>');assert(e.thumbnail?.url);assert.equal(e.color,0x8b5cf6);assert(!e.image);
});
test('configuração e desativação persistem por servidor',()=>{const d=new WelcomeStore(':memory:');try{d.configure('g','c','r');assert.equal(d.get('g')?.enabled,1);assert.equal(d.get('other'),undefined);d.toggle('g',false);assert.equal(d.get('g')?.enabled,0);assert.throws(()=>d.toggle('other',true));}finally{d.close();}});
test('reconhece comandos e aliases de boas-vindas',()=>{assert.deepEqual(parseWelcome('.boas-vindas teste @membro'),{action:'teste',args:['@membro']});assert.equal(parseWelcome('.boasvindas')?.action,'status');assert(isKnownPrefixCommand('.boasvindas configurar'));assert.equal(parseWelcome('.ping'),null);});
