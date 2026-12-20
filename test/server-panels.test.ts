import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MessageFlags,MessageFlagsBitField} from 'discord.js';
import type {ButtonInteraction,Message} from 'discord.js';
import {serverPanelCommand,recruitmentInteraction,recruitmentStartId,RULES,rulesPanel,staffRulesPanel,staffMediaFile,staffImageFormat,STAFF_RULES,isRulesGif,recruitmentPanel,recruitmentModal,RecruitmentStore,recruitmentSecondModal,HELPER_QUESTIONS,reviewButtons,rejectionModal,eligibility,parseServerPanelCommand,recruitmentDestination} from '../src/server-panels.ts';
import {isKnownPrefixCommand} from '../src/command-cleanup.ts';
test('regras organizadas por categorias e GIF como anexo sem conversão',()=>{
 const gif=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64');
 assert(isRulesGif(gif));assert(!isRulesGif(Buffer.from('invalid')));
 const p=rulesPanel(gif);assert.equal(RULES.length,5);assert.equal(p.files[0].name,'regras-veroxa.gif');assert.equal(p.files[0].attachment,gif);
 const s=JSON.stringify(p.components[0].toJSON());assert(s.includes('attachment://regras-veroxa.gif'));assert(s.includes('sem apelação'));for(const title of ['Canais de texto','Canais de voz','Conteúdo e segurança','Perfis e comportamento','Punições e moderação'])assert(s.includes(title));assert(s.includes('Bem-vindo à Vexora'));assert.equal(rulesPanel().files.length,0);
 assert(isKnownPrefixCommand('.regras'));
});
test('vagas usa destino privado configurado e modal sem dados pessoais',()=>{
 const id='123456789012345678',panel='223456789012345678';
 const p=recruitmentPanel(id),s=JSON.stringify(p.components[0].toJSON());assert(s.includes('nyvox:recruit:open:'+id));for(const part of ['RECRUTAMENTO | VEXORA™','Ter no mínimo 15 anos','Não possuir punições graves ativas','Requisitos Básicos'])assert(s.includes(part));
 const m=recruitmentModal(id,panel).toJSON(),second=recruitmentSecondModal('abc').toJSON();assert.equal(m.custom_id,'nyvox:recruit:helper1:'+id+':'+panel);assert.equal(m.components.length,5);assert.equal(second.components.length,2);assert.equal(HELPER_QUESTIONS.length,7);const modal=JSON.stringify(m)+JSON.stringify(second);for(const question of HELPER_QUESTIONS)assert(modal.includes(question.label));assert(!modal.includes('briga no chat'));assert(s.includes('Helper'));assert(!JSON.stringify(m).includes('Scripts'));
 assert(isKnownPrefixCommand('.vagas #canal'));
});

test('vagas persistem configuração, fecham formulário e isolam painéis antigos',()=>{
 const d=new RecruitmentStore(':memory:');try{
 d.configure('g','c','m','d');assert(d.requireOpen('g','c','m','d').enabled);d.toggle('g',false);
 assert.throws(()=>d.requireOpen('g','c','m','d'),/fechadas/);assert.deepEqual(recruitmentPanel('d',false).components[0].toJSON(),recruitmentPanel('d',true).components[0].toJSON());
 d.toggle('g',true);assert(d.requireOpen('g','c','m','d').enabled);d.configure('g','c','new','d');assert.throws(()=>d.requireOpen('g','c','m','d'));
 assert(isKnownPrefixCommand('.abrir vagas'));assert(isKnownPrefixCommand('.fechar vagas'));
 }finally{d.close();}
});
test('decisão única, motivo obrigatório, sem autoavaliação e sem acesso a registros de outros servidores',()=>{
 const d=new RecruitmentStore(':memory:');try{
 d.add('a','g','c','m','u');assert(d.pending('g','u'));
 assert.throws(()=>d.decide('g','a','c','m','u',true));assert.throws(()=>d.decide('other','a','c','m','staff',true));assert.throws(()=>d.decide('g','a','c','wrong','staff',true));
 assert.throws(()=>d.decide('g','a','c','m','staff',false));assert.equal(d.decide('g','a','c','m','staff',false,'Melhorar respostas').reason,'Melhorar respostas');assert.throws(()=>d.decide('g','a','c','m','staff',true));assert(!d.pending('g','u'));
 d.add('b','g','c','m2','u');assert.equal(d.decide('g','b','c','m2','staff',true).status,'approved');
 assert.equal(eligibility('15'),'15 anos');assert.equal(eligibility('17 anos'),'17 anos');for(const age of ['14','sim','121','-15','15.5'])assert.throws(()=>eligibility(age));
 assert(JSON.stringify(reviewButtons('a',true).toJSON()).includes('"disabled":true'));assert.equal(rejectionModal('a','staff').toJSON().custom_id,'nyvox:recruit:reason:a:staff');
 }finally{d.close();}
});

test('painel vagas aceita destino explícito ou salvo e mantém o comando anterior como alias',()=>{
 const id='123456789012345678';
 assert.deepEqual(parseServerPanelCommand('.painel vagas'),{command:'painel vagas',args:''});
 assert.deepEqual(parseServerPanelCommand('.PAINEL  VAGAS <#'+id+'>'),{command:'painel vagas',args:'<#'+id+'>'});
 assert.deepEqual(parseServerPanelCommand('.vagas'),{command:'painel vagas',args:''});
 assert.equal(parseServerPanelCommand('.painel outro'),null);
 assert.equal(recruitmentDestination('',id),id);assert.equal(recruitmentDestination('<#'+id+'>'),id);assert.equal(recruitmentDestination(''),undefined);
 assert.throws(()=>recruitmentDestination('canal-invalido',id));assert(isKnownPrefixCommand('.painel vagas'));
 const d=new RecruitmentStore(':memory:');try{d.configure('g','c','m',id);d.toggle('g',false);d.configure('g','c','new',id,false);assert.equal(d.get('g')?.enabled,0);assert.throws(()=>d.requireOpen('g','c','new',id),/fechadas/);}finally{d.close();}
});

test('GIF do recrutamento é mantido no banco e no painel aberto ou fechado',()=>{
 const gif=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64'),d=new RecruitmentStore(':memory:');try{
 d.saveBanner('g',gif);assert.deepEqual(d.banner('g'),gif);assert.equal(d.banner('other'),undefined);
 for(const open of [true,false]){const p=recruitmentPanel('123456789012345678',open,d.banner('g'));assert.equal(p.files[0].attachment.toString('base64'),gif.toString('base64'));assert(JSON.stringify(p.components[0].toJSON()).includes('attachment://recrutamento-vexora.gif'));}
 }finally{d.close();}
});

test('painel não mostra status e botão permanece ativo; aviso é privado e abertura é revalidada',async()=>{
 const d=new RecruitmentStore(':memory:'),g='123456789012345678',c='223456789012345678',m='323456789012345678',dest='423456789012345678',u='523456789012345678',bot='623456789012345678';
 try{
  const open=recruitmentPanel(dest,true),closed=recruitmentPanel(dest,false),json=JSON.stringify(open.components);
  assert.deepEqual(open.components[0].toJSON(),closed.components[0].toJSON());assert(json.includes('Fazer candidatura'));assert(!json.includes('Status:'));assert(!json.includes('Vagas fechadas'));assert(!json.includes('"disabled":true'));
  d.configure(g,c,m,dest,false);
  let replies:any[]=[],modals:any[]=[];
  const mock={customId:'nyvox:recruit:open:'+dest,isButton:()=>true,isModalSubmit:()=>false,guild:{id:g},channelId:c,user:{id:u,bot:false},client:{user:{id:bot}},message:{id:m,author:{id:bot},flags:new MessageFlagsBitField()},deferred:false,replied:false,reply:async(p:unknown)=>{replies.push(p);},showModal:async(p:unknown)=>{modals.push(p);}};
  assert(await recruitmentInteraction(mock as unknown as ButtonInteraction,()=>false,d));assert.equal(replies[0].flags,MessageFlags.Ephemeral);assert.match(replies[0].content,/fechadas/);assert.equal(modals.length,0);
  d.toggle(g,true);await recruitmentInteraction(mock as unknown as ButtonInteraction,()=>false,d);assert.equal(replies[1].flags,MessageFlags.Ephemeral);assert.match(replies[1].content,/abertas/);assert.equal(modals.length,0);
  const id=recruitmentStartId(dest,m,u);assert(id.length<=100);assert(JSON.stringify(replies[1].components).includes(id));
  const start={...mock,customId:id,message:{id:'private',author:{id:bot},flags:new MessageFlagsBitField(MessageFlags.Ephemeral)}};
  await recruitmentInteraction({...start,user:{id:'other',bot:false}} as unknown as ButtonInteraction,()=>false,d);assert.equal(modals.length,0);
  d.toggle(g,false);await recruitmentInteraction(start as unknown as ButtonInteraction,()=>false,d);assert.match(replies.at(-1).content,/fechadas/);assert.equal(modals.length,0);
  d.toggle(g,true);await recruitmentInteraction(start as unknown as ButtonInteraction,()=>false,d);assert.equal(modals.length,1);assert.equal(modals[0].toJSON().custom_id,'nyvox:recruit:helper1:'+dest+':'+m);
  d.configure(g,c,'new',dest,true);await recruitmentInteraction(start as unknown as ButtonInteraction,()=>false,d);assert.equal(modals.length,1);
 }finally{d.close();}
});

test('regras da staff usam container V2 e comando exclusivo separado das regras públicas',()=>{
 const p=staffRulesPanel(),json=p.components[0].toJSON(),s=JSON.stringify(json);
 assert.equal(p.flags,MessageFlags.IsComponentsV2);
 assert.equal(json.type,17);
 assert.equal(json.accent_color,undefined);
 assert.deepEqual(p.allowedMentions.parse,[]);
 assert.equal(STAFF_RULES.length,4);
 for(const title of ['Conduta','Moderação','Segurança e organização','Comunicação'])assert(s.includes(title));
 for(const level of ['🔴','🟡','🟢'])assert(s.includes(level));
 assert.deepEqual(parseServerPanelCommand('.regra staff'),{command:'regra staff',args:''});
 assert.deepEqual(parseServerPanelCommand('.REGRA  STAFF'),{command:'regra staff',args:''});
 assert.deepEqual(parseServerPanelCommand('.regras'),{command:'regras',args:''});
 assert.equal(parseServerPanelCommand('.regra outro'),null);
 assert(isKnownPrefixCommand('.regra staff'));
});

test('regras da staff aceitam GIF e fotos na galeria sem conversão',()=>{
 const gif=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aG1sAAAAASUVORK5CYII=','base64');
 const jpg=Buffer.from([255,216,255,224,0,2,255,217]);
 const webp=Buffer.from('524946460c000000574542505650384c00000000','hex');
 const files=[staffMediaFile(gif,'a.GIF',0),staffMediaFile(png,'b.png',1),staffMediaFile(jpg,'c.jpeg',2),staffMediaFile(webp,'d.webp',3)];
 const p=staffRulesPanel(files),json=p.components[0].toJSON();
 assert.equal(json.components[0].type,12);
 for(const f of files)assert(JSON.stringify(json).includes('attachment://'+f.name));
 assert.equal(p.files[0].attachment,gif);assert.equal(p.files[1].attachment,png);assert.equal(staffRulesPanel().files.length,0);
 assert.throws(()=>staffMediaFile(gif,'fake.png',0));assert.throws(()=>staffMediaFile(Buffer.from('not an image'),'fake.gif',0));assert.equal(staffImageFormat(Buffer.alloc(25*1024*1024+1)),undefined);
});

test('regras staff no plural e espaço após o ponto usam o painel privado',()=>{
 for(const cmd of ['.regras staff','. regras staff','. regra staff','.REGRAS  STAFF']){assert.deepEqual(parseServerPanelCommand(cmd),{command:'regra staff',args:''});assert(isKnownPrefixCommand(cmd));}
 assert.deepEqual(parseServerPanelCommand('.regras'),{command:'regras',args:''});
});

test('regras staff: erros de publicação usam container V2 privado e sem embed',async()=>{
 const replies:unknown[]=[];
 const m={content:'.regras staff',author:{id:'invalid',send:async(p:unknown)=>{replies.push(p);return {};}}};
 const store=new RecruitmentStore(':memory:');
 try{
 assert(await serverPanelCommand(m as unknown as Message<true>,()=>false,store));
 const p=replies[0] as ReturnType<typeof staffRulesPanel>;
 assert.equal(p.flags,MessageFlags.IsComponentsV2);assert.equal(p.components[0].toJSON().type,17);
 assert(!('content' in p));assert(!('embeds' in p));assert.deepEqual(p.allowedMentions.parse,[]);
 }finally{store.close();}
});
