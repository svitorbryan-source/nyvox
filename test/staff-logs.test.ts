import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {StaffLogStore,LOG_TYPES,logType,logsDefinition,logView,logColor,logDuration,VoiceSessions,voiceStatus,voiceLogView,destinationIssue,privateDestination} from '../src/staff-logs.ts';
import {PermissionFlagsBits as P,PermissionsBitField,OverwriteType,Collection} from 'discord.js';
import type {TextChannel} from 'discord.js';
import {TicketStore} from '../src/ticket-store.ts';
test('oito canais reconhecidos por nome, configuração isolada',()=>{const d=new StaffLogStore(':memory:');try{assert.deepEqual(LOG_TYPES,['punicoes','registro-de-tickets','call','auto-mod','logs','avaliacao','editados','deletados']);assert.equal(logType('editado'),'editados');assert.equal(logType('editadas'),'editados');assert.equal(logType('deletadas'),'deletados');for(const k of LOG_TYPES)assert.equal(logType('🗂️┃'+k),k);assert.equal(logType('📁┃punições'),'punicoes');assert.equal(logType('📁┃avaliação'),'avaliacao');assert.equal(logType('changelogs'),undefined);d.configure('g','staff',{call:'c',logs:'l'});assert.equal(d.get('g','call')?.channel,'c');assert.equal(d.get('other','call'),undefined);d.configure('g','staff',{logs:'new'});assert.equal(d.get('g','call'),undefined);d.disable('g');assert.equal(d.list('g').length,0);assert.equal(logsDefinition.toJSON().options?.length,4);}finally{d.close();}});
test('avaliação só do último ticket do próprio membro e uma vez',()=>{const d=new TicketStore(':memory:');try{const c={guild:'g',role:'r',category:'c',panel:'p',message:'m'};d.reserve(c,'u','suporte','1',1000);d.attach('g','1','x');assert.throws(()=>d.rate('g','u',5,2000));d.finish('g','1','staff',2000);assert.throws(()=>d.rate('g','x',5,3000));assert.throws(()=>d.rate('g','u',6,3000));assert.throws(()=>d.rate('other','u',5,3000));assert.equal(d.rate('g','u',5,3000).id,'1');assert.throws(()=>d.rate('g','u',4,3000));}finally{d.close();}});
test('registro contém somente campos fornecidos, horário e identidade Nyvox',()=>{const e=logView('Mensagem excluída',[{name:'Mensagem',value:'id'}],1000).toJSON();assert.equal(e.footer?.text,'Nyvox • Logs');assert.equal(e.fields?.length,1);assert.equal(e.timestamp,'1970-01-01T00:00:01.000Z');});

function channelMock(){
 const role=(id:string,name:string,managed=false,botId?:string)=>({id,name,managed,tags:{botId},permissions:new PermissionsBitField()});
 const everyone=role('g','everyone'),staff=role('s','Staff'),support=role('t','Suporte'),botRole=role('b','Nyvox',true,'bot'),ordinary=role('u','VIP');
 const roles=new Collection([everyone,staff,support,botRole,ordinary].map(r=>[r.id,r] as const));
 const me={id:'bot'};
 const overwrite=(id:string,allow:bigint,deny=0n,type=OverwriteType.Role)=>({id,type,allow:new PermissionsBitField(allow),deny:new PermissionsBitField(deny)});
 const overwrites=new Collection([['g',overwrite('g',0n,P.ViewChannel)],['s',overwrite('s',P.ViewChannel)],['t',overwrite('t',P.ViewChannel)],['b',overwrite('b',P.ViewChannel)]]);
 let publicChannel=false,botCanSend=true;
 const ch={guild:{id:'g',ownerId:'owner',members:{me},roles:{everyone,cache:roles}},permissionOverwrites:{cache:overwrites},permissionsFor:(x:{id:string})=>new PermissionsBitField(x.id==='bot'?(botCanSend?[P.ViewChannel,P.SendMessages,P.EmbedLinks]:[P.ViewChannel]):x.id==='g'?(publicChannel?[P.ViewChannel]:[]):[P.ViewChannel])} as unknown as TextChannel;
 return {ch,overwrites,overwrite,setPublic:(v:boolean)=>{publicChannel=v;},setBotCanSend:(v:boolean)=>{botCanSend=v;}};
}
test('logs respeitam permissões existentes sem exigir cargos selecionados',()=>{
 const {ch,overwrites,overwrite,setPublic,setBotCanSend}=channelMock();
 assert(privateDestination(ch));
 assert(privateDestination(ch,['s']));
 assert(privateDestination(ch,'s,t'));
 overwrites.set('u',overwrite('u',P.ViewChannel));
 assert(privateDestination(ch,['s']));
 overwrites.set('person',overwrite('person',P.ViewChannel,0n,OverwriteType.Member));
 assert(privateDestination(ch));
 setPublic(true);assert.match(destinationIssue(ch)!,/@everyone/);
 setPublic(false);setBotCanSend(false);assert.match(destinationIssue(ch)!,/Nyvox/);
});
test('configuração legada permanece legível, vínculo individual preserva demais canais',()=>{const d=new StaffLogStore(':memory:');try{d.configure('g',['t','s','s'],{logs:'a'});assert.equal(d.get('g','logs')?.role,'s,t');assert.equal(d.get('other','logs'),undefined);d.configure('g','s',{logs:'b'});assert.equal(d.get('g','logs')?.role,'s');const config=logsDefinition.toJSON().options?.find(x=>x.name==='configurar');assert(config&&'options' in config);assert.equal(config.options?.length??0,0);d.link('g','call','c');assert.equal(d.get('g','logs')?.channel,'b');assert.equal(d.get('g','call')?.channel,'c');d.link('g','call','d');assert.equal(d.get('g','call')?.channel,'d');}finally{d.close();}});

test('migração preserva vínculos e normaliza o nome antigo de edições',()=>{
 const dir=mkdtempSync(join(tmpdir(),'nyvox-logs-')),path=join(dir,'test.sqlite');
 try{
  const initial=new StaffLogStore(path);initial.configure('g','staff',{call:'c',punicoes:'p'});initial.close();
  const db=new DatabaseSync(path);db.prepare('INSERT INTO nyvox_staff_logs VALUES (?,?,?,?)').run('g','editado','e','staff');db.prepare('INSERT INTO nyvox_staff_logs VALUES (?,?,?,?)').run('other','deletados','d','staff');db.close();
  const next=new StaffLogStore(path);try{assert.deepEqual(next.list('g').map(x=>x.kind).sort(),['call','editados','punicoes']);assert.equal(next.get('g','editados')?.channel,'e');assert.equal(next.get('other','deletados')?.channel,'d');}finally{next.close();}
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('logs use event colors, compact fields and precise durations',()=>{
 assert.equal(logColor('📋 Canal criado'),0x57f287);
 assert.equal(logColor('📋 Canal excluído'),0xed4245);
 assert.equal(logColor('⚖️ Desbanimento'),0x57f287);
 assert.equal(logColor('🎫 Ticket avaliado'),0xf0b232);
 assert.equal(logDuration(15000),'15s');assert.equal(logDuration(65000),'1min 5s');
 const e=logView('📋 Canal criado',[{name:'Responsável',value:'<@123456789012345678>'},{name:'Motivo',value:'Teste'}]).toJSON();
 assert.equal(e.fields?.[0].inline,true);assert.equal(e.fields?.[1].inline,false);
});

test('sessões públicas são isoladas por servidor e membro, reiniciadas em troca e desconhecidas após reinício',()=>{
 const s=new VoiceSessions();
 assert.equal(s.transition('g','u',null,'a',1000),undefined);
 assert.equal(s.transition('h','u','a',null,2000),undefined);
 assert.equal(s.transition('g','v','a',null,2000),undefined);
 assert.equal(s.transition('g','u','a','b',61000),60000);
 assert.equal(s.transition('g','u','b',null,65000),4000);
 assert.equal(s.transition('g','u','b',null,66000),undefined);
 s.transition('g','u',null,'a',70000);s.clear('g');assert.equal(s.transition('g','u','a',null,80000),undefined);
});
test('registro de voz usa avatar, menção, status real, duração e somente canais disponíveis',()=>{
 const profile={id:'123456789012345678',name:'hz',avatar:'https://cdn.discordapp.com/embed/avatars/0.png'};
 const state={selfMute:true,serverMute:false,selfDeaf:false,serverDeaf:false,selfVideo:false,streaming:true};
 assert(voiceStatus(state).includes('Silenciado pelo membro'));assert(voiceStatus(state).includes('Ao vivo'));
 const e=voiceLogView(profile,null,'111111111111111111',state,undefined,{members:3,limit:99},1000).toJSON();
 assert.equal(e.color,0x57f287);assert.equal(e.thumbnail?.url,profile.avatar);assert.equal(e.footer?.text,'Nyvox • Voz');
 assert(e.fields?.some(f=>f.value.includes('<@'+profile.id+'>')));assert(e.fields?.some(f=>f.name==='Ocupação'&&f.value.includes('3 pessoas')));
 assert(!e.fields?.some(f=>f.name==='Saiu de'||f.name==='Tempo na call'));
 const leave=voiceLogView(profile,'111111111111111111',null,state,65000).toJSON();
 assert.equal(leave.color,0xed4245);assert(leave.fields?.some(f=>f.name==='Tempo na call'&&f.value==='1min 5s'));assert(!leave.fields?.some(f=>f.name==='Ocupação'||f.name==='Entrou em'));
 const unknown=voiceLogView(profile,'111111111111111111',null,state).toJSON();assert(unknown.fields?.some(f=>f.value.includes('entrada não registrada')));
 const move=voiceLogView(profile,'111111111111111111','222222222222222222',state,1000).toJSON();assert.equal(move.color,0x8b5cf6);assert(move.fields?.some(f=>f.name==='Entrou em'));
});
