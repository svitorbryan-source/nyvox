import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PUBLIC_CATEGORIES,HELP_SECTIONS,helpView,publicHelpCategory,helpInteraction} from '../src/help.ts';
import {definitions} from '../src/commands.ts';
import {VERSION} from '../src/release.ts';
import {MessageFlags,MessageFlagsBitField} from 'discord.js';
import type {Interaction} from 'discord.js';
const restricted=['say','recado','sorteio','encerrar','resortear','painel','historico','oferta','notificacoes','alertas','criarservidor','microbit','automation','cloud','rich','appbuilder','changeatualizar','economia','changelog','logs'];
test('ajuda pública exclui comandos administrativos e categorias vazias',()=>{
 const items=PUBLIC_CATEGORIES.flatMap(c=>c.items);
 const names=items.map(x=>x[0]);
 for(const n of restricted)assert(!names.includes(n),n);
 assert.equal(names.length,96);
 assert(!publicHelpCategory('equipe'));assert(!publicHelpCategory('servidor'));
 for(const d of definitions){const j=d.toJSON();if(j.default_member_permissions)assert(!names.includes(j.name),j.name);}
 assert.deepEqual(items.find(x=>x[0]==='ticket'),['ticket','Avalie seu atendimento após o encerramento.','/ticket avaliar nota:5']);
 assert(!items.some(x=>/\/ticket (painel|ativos|status)/.test(x[2])));
});
test('menu navega pelas categorias públicas, exemplos respeitam prefixos e versão atual',()=>{
 const p=helpView('123');const e=p.embed.toJSON();assert(e.footer?.text?.includes(VERSION));assert(e.footer?.text?.includes('96 comandos'));
 const opts=p.row.toJSON().components[0];assert('options' in opts);assert.equal(opts.options.length,PUBLIC_CATEGORIES.length+1);assert(!opts.options.some(x=>x.value==='equipe'||x.value==='servidor'));
 assert(helpView('123','economia').embed.toJSON().description?.includes('\x60.saldo\x60'));
 assert(helpView('123','utilidades').embed.toJSON().description?.includes('\x60/avatar\x60'));
 assert.throws(()=>helpView('123','equipe'));assert.throws(()=>helpView('123','servidor'));
 for(const c of PUBLIC_CATEGORIES){const v=helpView('123',c.id).embed.toJSON();assert(!v.fields?.length);assert(v.description&&v.description.length<=4096);for(const [,,example] of c.items)assert(v.description.includes('\x60'+example+'\x60'));} assert.equal(e.fields?.length,4);assert(e.footer?.text?.includes('14 categorias'));assert(e.fields?.some(f=>f.value.includes('Atendimento')));
});
test('menu só pode ser navegado por quem o abriu e não revela categoria restrita',async()=>{
 let updated=false,replied=false,payload:unknown;
 const mock={isStringSelectMenu:()=>true,customId:'nyvox:help:123',inGuild:()=>true,user:{id:'999'},values:['economia'],message:{flags:new MessageFlagsBitField()},update:async(p:unknown)=>{updated=true;payload=p;},reply:async()=>{replied=true;}};
 assert(await helpInteraction(mock as unknown as Interaction));assert(replied);assert(!updated);
 mock.user.id='123';mock.values=['equipe'];replied=false;
 assert(await helpInteraction(mock as unknown as Interaction));assert(replied);assert(!updated);
 mock.values=['economia'];replied=false;assert(await helpInteraction(mock as unknown as Interaction));assert(updated);assert(!replied);assert('embeds' in (payload as object));
 mock.message.flags=new MessageFlagsBitField(MessageFlags.IsComponentsV2);updated=false;assert(await helpInteraction(mock as unknown as Interaction));assert(updated);assert(!replied);assert(!('embeds' in (payload as object)));assert(JSON.stringify(payload).includes('nyvox:help:123'));
});

test('a central agrupa todas as categorias uma única vez e mostra descrições no menu',()=>{
 const ids=HELP_SECTIONS.flatMap(s=>[...s.ids]);
 assert.equal(new Set(ids).size,ids.length);
 assert.deepEqual([...ids].sort(),PUBLIC_CATEGORIES.map(c=>c.id).sort());
 const home=helpView('123');const menu=home.row.toJSON().components[0];
 assert('options' in menu);
 assert.equal(menu.placeholder,'Selecione uma categoria');
 assert(menu.options.every(o=>!o.default&&Boolean(o.description)));
 const page=helpView('123','atendimento');const e=page.embed.toJSON();
 assert(e.footer?.text?.endsWith('1 comando'));
 const selected=page.row.toJSON().components[0];assert('options' in selected);
 assert.deepEqual(selected.options.filter(o=>o.default).map(o=>o.value),['atendimento']);
});

test('todos os comandos sociais aparecem na ajuda pública',()=>{const c=publicHelpCategory('comunidade');assert(c);assert.deepEqual(c.items.map(x=>x[0]),['afk','rep','rankrep','rankchat','invites','aniversario','stats','feedback','staffon','lembrete']);});
