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
 assert(!items.some(x=>['/ticket painel','/ticket ativos','/ticket status'].some(prefix=>x[2].startsWith(prefix))));
});

test('início apresenta exatamente quatro botões e categorias usam paginação',()=>{
 const home=helpView('123');const e=home.embed.toJSON();
 assert(e.footer?.text?.includes(VERSION));assert(e.footer?.text?.includes('96 comandos'));
 const buttons=home.row.toJSON().components as Array<{custom_id:string}>;
 assert.equal(buttons.length,4);
 assert(buttons.every(b=>b.custom_id.startsWith('nyvox:help:123:')));
 for(const section of HELP_SECTIONS){
  const first=helpView('123',section.id,0).embed.toJSON();
  assert(first.description&&first.description.length<=4096);
  assert(first.footer?.text?.includes('Página 1/'));
  assert(helpView('123',section.id,0).row.toJSON().components.length>=2);
 }
 assert(helpView('123','economia').embed.toJSON().description?.includes('**.saldo**'));
 assert(helpView('123','utilidades',1).embed.toJSON().description?.includes('**/avatar**'));
 assert.throws(()=>helpView('123','equipe'));
});

test('as quatro categorias agrupam todos os comandos públicos sem duplicação',()=>{
 const ids=HELP_SECTIONS.flatMap(s=>[...s.ids]).filter(id=>PUBLIC_CATEGORIES.some(c=>c.id===id));
 assert.equal(new Set(ids).size,ids.length);
 assert.deepEqual([...ids].sort(),PUBLIC_CATEGORIES.map(c=>c.id).sort());
 assert.equal(HELP_SECTIONS.length,4);
 for(const section of HELP_SECTIONS){
  const pages=Math.ceil(section.ids.flatMap(id=>PUBLIC_CATEGORIES.find(c=>c.id===id)?.items??[]).length/12);
  for(let page=0;page<pages;page++){
   const e=helpView('123',section.id,page).embed.toJSON();
   assert(e.description&&e.description.length<=4096);
  }
 }
});

test('navegação por botões só pode ser usada por quem abriu o menu',async()=>{
 let updated=false,replied=false,payload:unknown;
 const mock:{isButton:()=>boolean;isStringSelectMenu:()=>boolean;customId:string;inGuild:()=>boolean;user:{id:string};message:{flags:MessageFlagsBitField};update:(p:unknown)=>Promise<void>;reply:()=>Promise<void>}={
  isButton:()=>true,isStringSelectMenu:()=>false,customId:'nyvox:help:123:economia:0',
  inGuild:()=>true,user:{id:'999'},message:{flags:new MessageFlagsBitField()},
  update:async(p:unknown)=>{updated=true;payload=p;},reply:async()=>{replied=true;}
 };
 assert(await helpInteraction(mock as unknown as Interaction));assert(replied);assert(!updated);
 mock.user.id='123';replied=false;
 assert(await helpInteraction(mock as unknown as Interaction));assert(updated);assert(!replied);
 assert(JSON.stringify(payload).includes('nyvox:help:123:'));
 mock.customId='nyvox:help:123:utilidades:1';updated=false;
 assert(await helpInteraction(mock as unknown as Interaction));assert(updated);
 mock.customId='nyvox:help:123:inicio';updated=false;
 mock.message.flags=new MessageFlagsBitField(MessageFlags.IsComponentsV2);
 assert(await helpInteraction(mock as unknown as Interaction));assert(updated);assert(!('embeds' in (payload as object)));
});

test('todos os comandos sociais aparecem na ajuda pública',()=>{
 const c=publicHelpCategory('comunidade');assert(c);
 assert.deepEqual(c.items.map(x=>x[0]),['afk','rep','rankrep','rankchat','invites','aniversario','stats','feedback','staffon','lembrete']);
});
