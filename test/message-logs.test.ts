import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ChannelType,PermissionFlagsBits as P,PermissionsBitField} from 'discord.js';
import type {Message} from 'discord.js';
import {canLogMessage,messageChanged,messageLogView,safeMessageText} from '../src/message-logs.ts';
function msg(content:string,options:{public?:boolean;bot?:boolean;partial?:boolean}={}){
 const id='123456789012345678',channelId='223456789012345678';
 const c={type:ChannelType.GuildText,permissionsFor:()=>new PermissionsBitField(options.public===false?0n:P.ViewChannel)};
 return {id,channelId,guild:{id,roles:{everyone:{}},channels:{cache:new Map([[channelId,c]])}},author:{id,username:'membro',bot:options.bot??false,displayAvatarURL:()=> 'https://cdn.discordapp.com/embed/avatars/0.png'},partial:options.partial??false,content,attachments:new Map(),createdTimestamp:1000,url:'https://discord.com/channels/'+id+'/'+channelId+'/'+id} as unknown as Message;
}
test('registros só de mensagens públicas conhecidas e sem comandos',()=>{
 assert(canLogMessage(msg('oi')));assert(!canLogMessage(msg('oi',{public:false})));assert(!canLogMessage(msg('oi',{bot:true})));assert(!canLogMessage(msg('oi',{partial:true})));assert(!canLogMessage(msg('.up @membro')));
 assert(!messageChanged(msg('oi'),msg('oi')));assert(messageChanged(msg('oi'),msg('olá')));
});
test('painel edição e exclusão com avatar, conteúdo, horário e sem atribuir autoria da exclusão',()=>{
 const a=msg('parabenz'),b=msg('parabens');
 const e=messageLogView('editados',a,b,2000).toJSON();assert.equal(e.color,0xfee75c);assert(e.thumbnail?.url);assert(e.fields?.some(x=>x.name==='Antes da edição'&&x.value.includes('parabenz')));assert(e.fields?.some(x=>x.name==='Depois da edição'&&x.value.includes('parabens')));assert(e.fields?.some(x=>x.name==='Mensagem'&&x.value.includes('discord.com/channels')));
 const d=messageLogView('deletados',a).toJSON();assert.equal(d.color,0xed4245);assert(d.description?.includes('Autor da mensagem'));assert(!d.fields?.some(x=>x.name==='Depois da edição'));
});
test('conteúdo limitado e dados sensíveis comuns ocultados, sem menções ativas',()=>{
 const s=safeMessageText('senha: abc123 @everyone email@site.com https://example.org/secret 123.456.789-00');for(const x of ['abc123','email@site.com','https://example.org','123.456.789-00','@everyone'])assert(!s.includes(x));
 assert(safeMessageText('x'.repeat(4000)).length<1000);
 const e=messageLogView('editados',msg('x'.repeat(4000)),msg('y'.repeat(4000))).toJSON();assert(e.fields?.every(x=>x.value.length<=1024));
});
