import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PermissionFlagsBits as P,OverwriteType,PermissionsBitField} from 'discord.js';
import {TicketStore,ticketActor} from '../src/ticket-store.ts';
import {ticketPanel,ticketOverwrites,ticketDefinition,deleteTicketChannel,ticketPanelTopic,ticketRatingPrompt,ticketRatingModal,sendTicketRating} from '../src/tickets.ts';
const cfg={guild:'g',role:'staff',category:'cat',panel:'panel',message:'msg'};
test('painel V2 humano com banner, quatro opções e sem IA',()=>{const p=ticketPanel('Vexora',undefined,false,{name:'ticket-nyvox.png',attachment:Buffer.from('x')});const json=p.components[0].toJSON();const s=JSON.stringify(json);assert(p.files.length===1);assert(s.includes('attachment://ticket-nyvox.png'));assert.equal(ticketPanel('Vexora').files.length,0);assert(s.includes('Pagamento / VIP'));assert(s.includes('Denúncia'));assert(s.includes('Selecione uma opção'));assert(!s.includes('suporte_ia'));assert.deepEqual(ticketDefinition.toJSON().options?.map(x=>x.name),['painel','ativos','status','transferir','prioridade','avaliar']);assert(!ticketPanelTopic('suporte_ia'));assert(ticketPanelTopic('compras'));assert(ticketPanelTopic('parceria'));assert(s.includes('Parceria'));assert(s.includes('"value":"parceria"'));assert(!ticketPanelTopic('outros'));});
test('overwrites privados, sem administrador concedido',()=>{const a=ticketOverwrites('g','bot','staff','owner');assert.equal(a.length,4);assert.equal(a[0].type,OverwriteType.Role);assert(new PermissionsBitField(a[0].deny).has(P.ViewChannel));assert(a.slice(1).every(x=>!new PermissionsBitField(x.allow).has(P.Administrator)));assert.throws(()=>ticketOverwrites('g','bot','g','owner'));});
test('ticket único, isolamento, assunção e encerramento',()=>{const d=new TicketStore(':memory:');try{d.configure(cfg);assert.deepEqual({...d.config('g')},cfg);const t=d.reserve(cfg,'u','suporte','1',1000);assert.equal(t.status,'pending');assert.throws(()=>d.reserve(cfg,'u','outros','2',2000));assert.equal(d.get('x','1'),undefined);d.attach('g','1','chan');assert.equal(d.byChannel('g','chan')?.status,'open');assert.throws(()=>ticketActor(t,'u',false,'claim'));assert.throws(()=>ticketActor(t,'x',false,'close'));assert.doesNotThrow(()=>ticketActor(t,'u',false,'close'));assert.doesNotThrow(()=>ticketActor(t,'staff',true,'claim'));d.claim('g','1','a');assert.throws(()=>d.claim('g','1','b'));d.finish('g','1','u',2000);assert.equal(d.list('g').length,0);assert.throws(()=>d.reserve(cfg,'u','outros','3',3000));assert.equal(d.reserve(cfg,'u','outros','4',62000).status,'pending');}finally{d.close();}});
test('reserva pendente não pode ser descartada antes da janela de recuperação',()=>{const d=new TicketStore(':memory:');try{d.reserve(cfg,'u','parceria','x',1000);assert.equal(d.discardPending('g','x',60999),false);assert.equal(d.discardPending('outro','x',62000),false);assert.equal(d.discardPending('g','x',62000),true);assert.equal(d.active('g','u'),undefined);}finally{d.close();}});

test('encerrar exclui somente canal registrado, e falha não fecha banco',async()=>{const d=new TicketStore(':memory:');try{d.reserve(cfg,'u','suporte','1',1000);const t=d.attach('g','1','chan');let calls=0;const ch={id:'chan',guild:{id:'g'},parentId:'cat',topic:'nyvox-ticket:1',delete:async()=>{calls++;}};await assert.rejects(()=>deleteTicketChannel(d,t,{...ch,id:'outro'},'u'));assert.equal(calls,0);await assert.rejects(()=>deleteTicketChannel(d,t,{...ch,delete:async()=>{throw Error('sem permissão');}},'u'));assert.equal(d.get('g','1')?.status,'open');await deleteTicketChannel(d,t,ch,'u');assert.equal(calls,1);assert.equal(d.get('g','1')?.status,'closed');await assert.rejects(()=>deleteTicketChannel(d,t,ch,'u'));assert.equal(calls,1);}finally{d.close();}});

test('avaliação vinculada ao ticket correto, apenas solicitante, uma vez e até 24 horas',()=>{
 const d=new TicketStore(':memory:');try{
 d.reserve(cfg,'u','suporte','1',1000);d.attach('g','1','chan');assert.throws(()=>d.rateTicket('g','1','u',5,'',2000));
 d.finish('g','1','staff',2000);d.reserve(cfg,'u','suporte','2',65000);d.attach('g','2','chan2');d.finish('g','2','staff',66000);
 assert.throws(()=>d.rateTicket('g','1','other',5,'',67000));assert.throws(()=>d.rateTicket('other','1','u',5,'',67000));assert.throws(()=>d.rateTicket('g','1','u',0,'',67000));
 assert.equal(d.rateTicket('g','1','u',5,'  Ótimo  ',67000).id,'1');assert.deepEqual({...d.rating('g','1')},{rating:5,comment:'Ótimo'});
 assert.throws(()=>d.rateTicket('g','1','u',1,'',67000));assert.throws(()=>d.rateTicket('g','2','u',5,'',66000+86400001));assert.equal(d.rate('g','u',4,67000).id,'2');assert.throws(()=>d.rateTicket('g','2','u',5,'',67000));
 }finally{d.close();}
});
test('convite privado e modal têm identificação do ticket e comentário opcional',async()=>{
 const d=new TicketStore(':memory:');try{
 d.reserve(cfg,'u','suporte','1',1000);d.attach('g','1','chan');const t=d.finish('g','1','staff',2000);
 const payload=ticketRatingPrompt(t,'Vexora');assert(JSON.stringify(payload.components).includes('nyvox:ticket:rate:g:1'));assert.deepEqual(payload.allowedMentions.parse,[]);
 const modal=ticketRatingModal('g','1').toJSON();assert.equal(modal.custom_id,'nyvox:ticket:rating:g:1');assert.equal(modal.components.length,2);assert(JSON.stringify(modal).includes('"required":false'));
 let sent=0;const guild={id:'g',name:'Vexora',client:{users:{fetch:async(id:string)=>{assert.equal(id,'u');return {bot:false,send:async()=>{sent++;}};}}}} as unknown as import('discord.js').Guild;
 assert(await sendTicketRating(guild,t));assert.equal(sent,1);
 const blocked={...guild,client:{users:{fetch:async()=>({bot:false,send:async()=>{throw Error('DM fechada');}})}}} as unknown as import('discord.js').Guild;assert.equal(await sendTicketRating(blocked,t),false);
 }finally{d.close();}
});

test('proposta de parceria utiliza o mesmo fluxo privado de tickets',()=>{const d=new TicketStore(':memory:');try{const t=d.reserve(cfg,'partner','parceria','partnership',1000);assert.equal(t.topic,'parceria');assert.equal(d.attach('g','partnership','private').status,'open');assert.throws(()=>d.reserve(cfg,'partner','suporte','other',62000));}finally{d.close();}});

test('prioridade e transferência isoladas por servidor e apenas em tickets abertos',()=>{const d=new TicketStore(':memory:');try{d.reserve(cfg,'u','suporte','1',1000);d.attach('g','1','chan');d.reserve(cfg,'v','suporte','2',2000);d.attach('g','2','chan2');assert.equal(d.get('g','1')?.priority,'normal');assert.equal(d.transfer('g','1','staff2').claimed,'staff2');assert.throws(()=>d.transfer('x','1','staff3'));assert.equal(d.setPriority('g','2','urgente').priority,'urgente');assert.equal(d.list('g')[0].id,'2');assert.throws(()=>d.setPriority('g','1','invalid'));d.finish('g','1','u',3000);assert.throws(()=>d.transfer('g','1','staff3'));assert.throws(()=>d.setPriority('g','1','alta'));}finally{d.close();}});
