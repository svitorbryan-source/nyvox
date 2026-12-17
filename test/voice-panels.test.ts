import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AttachmentBuilder,ChannelType} from 'discord.js';
import type {VoiceState} from 'discord.js';
import {VoicePanelStore,clock,eligibleVoice,rankPanel,tempPanel} from '../src/voice-panels.ts';
import {isKnownPrefixCommand} from '../src/command-cleanup.ts';
test('tempo persistido, isolamento, opt-out e configuração de salas',()=>{const d=new VoicePanelStore(':memory:');try{d.rank('g','c','m');d.add('g','u',3600000);d.add('g','u',1200);assert.equal(d.top('g')[0].ms,3601200);assert.equal(d.top('other').length,0);d.opt('g','u',true);d.add('g','u',1000);assert.equal(d.top('g').length,0);d.opt('g','u',false);d.add('g','u',1000);assert.equal(d.top('g')[0].ms,1000);d.temp('g','l','cat','p','m2');assert.equal(d.config('g')?.rankMessage,'m');d.create('g','r','u');assert.throws(()=>d.create('g','r2','u'));d.transfer('g','r','v');assert.equal(d.owned('g','v')?.channel,'r');d.remove('g','r');assert.equal(d.rooms('g').length,0);}finally{d.close();}});
test('painéis componentes reais, top 10 e controles',()=>{assert.equal(clock(139556000),'38:45:56');const rows=Array.from({length:10},(_,i)=>({id:'12345678901234567'+i,name:'membro '+i,avatar:'https://cdn.discordapp.com/embed/avatars/0.png',ms:1000}));const p=JSON.stringify(rankPanel(rows).components[0].toJSON());assert(p.includes('Call Rank'));assert(p.includes('🥇'));assert(p.includes('#10'));const t=JSON.stringify(tempPanel().components[0].toJSON());for(const action of ['rename','private','public','lock','unlock','kick','transfer','allow','deny','limit'])assert(t.includes('nyvox:temp:'+action));assert(isKnownPrefixCommand('.painel tempvoice'));});

test('RankVoice não usa banner padrão e preserva apenas imagem enviada',()=>{
 const initial=rankPanel([],1000,true);assert.equal(initial.files.length,0);
 const updated=rankPanel([],2000,false);assert.equal(updated.files.length,0);
 const customRank=new AttachmentBuilder(Buffer.from('x'),{name:'rankvoice-custom.png'});
 const withRankImage=rankPanel([],3000,false,customRank.name??undefined,customRank);assert.equal(withRankImage.files.length,1);assert(JSON.stringify(withRankImage.components[0].toJSON()).includes('attachment://rankvoice-custom.png'));
 // TempVoice não usa mais arte padrão: a imagem só aparece quando o painel é publicado com imagem enviada.
 assert.equal(tempPanel().files.length,0);
 const custom=new AttachmentBuilder(Buffer.from('x'),{name:'tempvoice-custom.png'});
 const withImage=tempPanel(custom);assert.equal(withImage.files.length,1);assert(JSON.stringify(withImage.components[0].toJSON()).includes('attachment://tempvoice-custom.png'));
});

test('seletor de limite inclui opção personalizada',()=>{const s=JSON.stringify(tempPanel().components[0].toJSON());assert(s.includes('Limite de usuários na sala...'));assert(s.includes('"value":"custom"'));assert(s.includes('Sem limite'));});

test('RankVoice contabiliza calls privadas quando o próprio membro tem acesso',()=>{
 const d=new VoicePanelStore(':memory:');
 try{
  d.rank('g','rank','message');
  const member={user:{bot:false}};
  let canJoin=true;
  const voice={id:'voice',type:ChannelType.GuildVoice,permissionsFor:(target:unknown)=>({has:()=>target===member&&canJoin})};
  const guild={id:'g',afkChannelId:null,channels:{cache:{get:(id:string)=>id==='rank'?{type:ChannelType.GuildText,permissionsFor:()=>({has:()=>false})}:undefined}}};
  const state={guild,id:'u',member,channel:voice};
  assert.equal(eligibleVoice(state as unknown as VoiceState,d),true);
  canJoin=false;
  assert.equal(eligibleVoice(state as unknown as VoiceState,d),false);
 }finally{d.close();}
});
