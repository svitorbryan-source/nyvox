import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BioxLinks,type PublicProfile} from '../src/biox.ts';
import {parsePrefix} from '../src/prefix.ts';
const a='111111111111111111',b='222222222222222222';
test('BioX prova controle da bio, impede duplicidade e respeita publicação e revogação',async()=>{
 const p:PublicProfile={user_id:'12345678-1234-1234-1234-123456789012',username:'teste',bio:'Oi',published:true};
 let visible=true;
 const db=new BioxLinks(':memory:',async()=>visible?{...p}:null);
 try{
  const first=await db.begin(a,'teste',100);
  assert.match(first.code,/^NYVOX-[a-f0-9]{32}$/);
  assert.equal(db.copyCode(a,first.code,100),first.code);
  assert.throws(()=>db.copyCode(b,first.code,100));
  assert.throws(()=>db.copyCode(a,first.code,600100));
  await assert.rejects(db.confirm(a,11000));
  const second=await db.begin(b,'teste',12000);
  p.bio=first.code;
  await assert.rejects(db.confirm(b,23000));
  assert.equal((await db.confirm(a,24000)).username,'teste');
  assert.throws(()=>db.copyCode(a,first.code,24001));
  p.bio=second.code;
  await assert.rejects(db.confirm(b,34000));
  assert.equal((await db.profile(a))?.username,'teste');
  p.username='renomeado';assert.equal((await db.profile(a))?.username,'renomeado');
  visible=false;assert.equal(await db.profile(a),null);
  assert.equal(db.unlink(a),true);assert.equal(await db.profile(a),null);
 }finally{db.close();}
});
test('BioX rejeita código expirado e parser inválido',async()=>{
 const db=new BioxLinks(':memory:',async()=>({user_id:'12345678-1234-1234-1234-123456789012',username:'teste',bio:'',published:true}));
 try{await db.begin(a,'teste',0);await assert.rejects(db.confirm(a,600000));assert.deepEqual(parsePrefix('.vincular teste'),{name:'vincular',bioxUsername:'teste'});assert.deepEqual(parsePrefix('.vincular'),{name:'vincular'});assert.throws(()=>parsePrefix('.vincular https://evil.example'));assert.deepEqual(parsePrefix('.desvincular'),{name:'desvincular'});}finally{db.close();}
});

import {bioxPanel,bioxAction,bioxModal,bioxCodePayload,bioxCopyCode,bioxCodeView,bioxMessageCode} from '../src/biox-ui.ts';
test('painel BioX funciona sem DM e restringe botões a quem iniciou',()=>{
 const panel=bioxPanel(a,'teste');
 const buttons=panel.row.toJSON().components;
 assert.equal(buttons.length,3);
 assert.deepEqual(bioxAction('nyvox:biox:start:'+a+':teste',a),{action:'start',username:'teste'});
 assert.throws(()=>bioxAction('nyvox:biox:start:'+a+':teste',b));
 assert.throws(()=>bioxAction('nyvox:biox:confirm:'+a+':teste',a));
 assert.equal(bioxModal(a).toJSON().custom_id,'nyvox:biox:modal:'+a);
 const code='NYVOX-'+'a'.repeat(32);
 const payload=bioxCodePayload(a,{username:'teste',code});
 assert.equal(payload.components[0].toJSON().components.length,3);
 assert.deepEqual(bioxAction('nyvox:biox:copy:'+a,a),{action:'copy',username:undefined});
 assert.throws(()=>bioxAction('nyvox:biox:copy:'+a,b));
 assert.equal(bioxCopyCode(payload.embeds[0].toJSON().description),code);
 assert.throws(()=>bioxCopyCode('sem código'));
});


test('código de vinculação pode ser lido de mensagem V2 ou antiga',()=>{
 const code='NYVOX-'+'a'.repeat(32),p=bioxCodeView('123',{username:'teste',code});
 assert.equal(bioxMessageCode({embeds:[],components:p.components}),code);
 assert.equal(bioxMessageCode({embeds:[{description:'Código: '+code}],components:[]}),code);
 assert.throws(()=>bioxMessageCode({embeds:[],components:[]}));
});
