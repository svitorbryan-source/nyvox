import {test} from 'node:test';import assert from 'node:assert/strict';
import {ChannelType} from 'discord.js';
import {MODELS,sourceStructure,describe,serverPanel,assertSession,publicRoleStructure} from '../src/server-tools.ts';
import {parsePrefix} from '../src/prefix.ts';
test('dois painéis independentes e modelos limitados',()=>{
 assert.equal(Object.keys(MODELS).length,5);
 for(const m of Object.values(MODELS)){
  assert(m.structure.groups.length<=5);assert(m.structure.groups.reduce((n,g)=>n+g.channels.length,0)<=20);
  assert(m.structure.roles.length<=5);assert(describe(m.structure).length<=3500);
 }
 for(const [cmd,mode] of [['criarservidor','build'],['inspiraserver','inspire']] as const){
  assert.deepEqual(parsePrefix('.'+cmd),{name:cmd});assert.equal(serverPanel(mode).row.toJSON().components.length,2);
 }
});
test('inspirar exclui privados e tipos não compatíveis, sem copiar cargos',()=>{
 const row=(id:string,parentId:string|null,name:string,type:number,visible=true)=>({id,parentId,name,type,public:visible,position:0});
 const s=sourceStructure([row('1',null,'Publico',ChannelType.GuildCategory),row('2','1','chat',ChannelType.GuildText),row('3','1','privado',ChannelType.GuildText,false),row('4','1','voz',ChannelType.GuildVoice),row('5','1','forum',ChannelType.GuildForum),row('6',null,'Staff',ChannelType.GuildCategory,false),row('7','6','interno',ChannelType.GuildText)]);
 assert.deepEqual(s,{groups:[{name:'Publico',channels:[{name:'chat',kind:'text'},{name:'voz',kind:'voice'}]}],roles:[]});
});
test('sessão vinculada ao usuário, servidor, canal e expiração',()=>{
 const s={id:'x',actor:'u',origin:'g',channel:'c',mode:'build' as const,step:'model' as const,expires:1000};
 assert.doesNotThrow(()=>assertSession(s,'u','g','c',0));assert.throws(()=>assertSession(s,'outro','g','c',0));assert.throws(()=>assertSession(s,'u','g','outro',0));assert.throws(()=>assertSession(s,'u','g','c',1000));
});

test('referência importa somente cargos decorativos não gerenciados e não administrativos',()=>{
 const role=(name:string,extras={})=>({name,color:0x8b5cf6,managed:false,hoist:true,everyone:false,admin:false,position:1,...extras});
 assert.deepEqual(publicRoleStructure([role('Membro'),role('Bot',{managed:true}),role('Admin',{admin:true}),role('Privado',{hoist:false}),role('@everyone',{everyone:true})]),[{name:'Membro',color:0x8b5cf6}]);
});
