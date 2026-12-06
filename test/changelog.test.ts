import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ChangelogStore,changelogName,changelogPayload,changelogDefinition,manualChangelog} from '../src/changelog.ts';
import {VERSION,RELEASE,releaseReady,versionCompare,validReleaseNotes} from '../src/release.ts';
test('versão única e notas atuais',()=>{assert(releaseReady());assert.equal(versionCompare('2.10.0','2.9.0'),1);assert.equal(versionCompare('2.0.0','2.1.0'),-1);assert.equal(versionCompare('abc','2.0.0'),null);assert.equal(changelogDefinition.toJSON().options?.length,3);});
test('changelog detecta canal com emoji e grafia alternativa',()=>{for(const n of ['📋┃ChangeLog','📋・change-logs','chance logs','changelogs','change'])assert(changelogName(n),n);assert(!changelogName('chat-geral'));assert(!changelogName('not-changelog'));});
test('registro de publicação isolado, idempotente e não anuncia downgrade',()=>{const d=new ChangelogStore(':memory:');try{d.configure('g','a');assert(d.shouldPublish(d.get('g')!,'2.1.0'));d.mark('g','2.1.0','m');assert(!d.shouldPublish(d.get('g')!,'2.1.0'));assert(!d.shouldPublish(d.get('g')!,'2.0.0'));assert(d.shouldPublish(d.get('g')!,'2.2.0'));d.configure('g','b');assert(!d.shouldPublish(d.get('g')!,'2.1.0'));d.disable('g');assert(!d.shouldPublish(d.get('g')!,'2.2.0'));d.configure('other','c');assert(d.shouldPublish(d.get('other')!,VERSION));}finally{d.close();}});
test('publicação bilingue com banner e versão, menções desabilitadas por padrão',()=>{const p=changelogPayload();const s=JSON.stringify(p.components.map(c=>c.toJSON()));assert(p.files.length===1);assert(s.includes('Nova Atualização / New Update'));assert(s.includes('Nyvox • Release '+VERSION+' •'));assert(s.includes('English (United States)'));assert.deepEqual(p.allowedMentions.roles,[]);});

test('changelog apresenta a identidade real do bot e não notifica o autor',()=>{const id='1577423127619829912',avatar='https://cdn.discordapp.com/avatars/'+id+'/test.png';const p=changelogPayload(false,Date.now(),undefined,{id,avatar});const s=JSON.stringify(p.components.map(c=>c.toJSON()));assert(s.includes('New Update — Nyvox'));assert(s.includes(avatar));assert(s.includes('Publicado por / Posted by <@'+id+'>'));assert.deepEqual(p.allowedMentions.parse,[]);assert.deepEqual(p.allowedMentions.roles,[]);});

test('notas públicas são curtas, únicas, não vazias e bilíngues',()=>{
 assert(validReleaseNotes(RELEASE));
 assert(!validReleaseNotes({pt:[],en:[]}));
 assert(!validReleaseNotes({pt:['Mudança'],en:[]}));
 assert(!validReleaseNotes({pt:['x'.repeat(101)],en:['Change']}));
 assert(!validReleaseNotes({pt:['Mudança\nDetalhes'],en:['Change']}));
 assert(!validReleaseNotes({pt:['A','A'],en:['A','B']}));
 assert(!validReleaseNotes({pt:['a','b','c','d','e','f'],en:['a','b','c','d','e','f']}));
 assert(validReleaseNotes({pt:['Correção de tickets.'],en:['Ticket fix.']}));
});
test('changelog mostra apenas as notas públicas da versão atual',()=>{
 const s=JSON.stringify(changelogPayload(false,1000).components.map(c=>c.toJSON()));
 for(const line of [...RELEASE.pt,...RELEASE.en])assert(s.includes(line));
 assert(!/GitHub|preservad|preserved|testes aprovados|tests passed/i.test(s));
});

test('atualização manual usa somente o canal configurado, publica uma vez e respeita desativação',async()=>{
 const d=new ChangelogStore(':memory:');let sent=0;
 const ch={id:'changes',type:0,guild:{id:'guild'},permissionsFor:()=>({has:()=>true}),messages:{fetch:async()=>new Map()},send:async()=>{sent++;return {id:'posted'};}};
 // Discord collection provides find; use a tiny mock with equivalent behavior.
 ch.messages.fetch=async()=>Object.assign(new Map(),{find:()=>undefined});
 const g={id:'guild',name:'Vexora',channels:{fetch:async(id:string)=>{assert.equal(id,'changes');return ch;}},members:{me:{}},roles:{cache:new Map()},client:{user:{id:'123456789012345678',displayAvatarURL:()=> 'https://cdn.discordapp.com/avatar.png'}}} as unknown as import('discord.js').Guild;
 try{d.configure('guild','changes');assert.equal((await manualChangelog(g,d)).status,'posted');assert.equal((await manualChangelog(g,d)).status,'already');assert.equal(sent,1);d.disable('guild');await assert.rejects(manualChangelog(g,d));assert.equal(sent,1);}finally{d.close();}
});
