import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EmbedBuilder,MessageFlags,ActionRowBuilder,ButtonBuilder,ButtonStyle} from 'discord.js';
import {containerPayload,embedContainer,logPresentation,privateTextPanel,componentText,v2Edit} from '../src/container-view.ts';
import {brandedContainerPayload,embed,giveawayUpdatePayload} from '../src/views.ts';
test('container neutro mantém texto, campos, anexos, miniaturas e controles',()=>{
 const e=new EmbedBuilder().setColor(0x8b5cf6).setTitle('Título').setDescription('Descrição').addFields({name:'ID',value:'123'},{name:'Motivo',value:'Teste'}).setThumbnail('https://example.com/avatar.png').setImage('attachment://registro.png').setFooter({text:'Nyvox • Logs'}).setTimestamp(1000);
 const row=new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setLabel('Abrir').setCustomId('sample').setStyle(ButtonStyle.Primary));
 const p=containerPayload([e],[row]);const json=JSON.stringify(p);
 assert.equal(p.flags,MessageFlags.IsComponentsV2);assert(!('embeds' in p));assert(!('content' in p));
 for(const v of ['Título','Descrição','ID','123','Motivo','Teste','attachment://registro.png','avatar.png','sample'])assert(json.includes(v));
 assert(!json.includes('accent_color'));assert(!json.includes('Nyvox • Logs'));assert(!json.includes('1970'));assert.deepEqual(p.allowedMentions.parse,[]);
});
test('logs são distintos sem depender de cor e alertas críticos mantêm vermelho',()=>{
 const create=logPresentation('Canal criado'),del=logPresentation('Canal excluído'),edit=logPresentation('Canal renomeado');
 assert(create.title.startsWith('🟢'));assert.equal(create.accent,undefined);assert(del.title.startsWith('🔴'));assert.equal(del.accent,0xed4245);assert(edit.title.startsWith('📝'));
 const c=embedContainer(new EmbedBuilder().setTitle('Canal criado').setDescription('Registro de atividade'),{...create,stripDescription:true}).toJSON();assert(!('accent_color' in c));assert(!JSON.stringify(c).includes('Registro de atividade'));
});
test('banners continuam como attachment://; rodapés úteis não são descartados',()=>{
 const p=brandedContainerPayload(embed('Comunicado','Texto','recado').setFooter({text:'Publicado por Hz'}));
 assert.equal(p.files.length,1);assert(JSON.stringify(p).includes('attachment://'+p.files[0].name));assert(JSON.stringify(p).includes('Publicado por Hz'));
 const c=embedContainer(new EmbedBuilder().setDescription('x'.repeat(4096))).toJSON();assert(c.components.length>=2);
});

test('sorteio V2 preserva anexo e controles durante refresh e encerramento',()=>{
 const message={flags:{has:()=>true},attachments:{find:(fn:(a:{name:string})=>boolean)=>[{name:'sorteio-nyvox.png'}].find(fn)},embeds:[]} as unknown as Parameters<typeof giveawayUpdatePayload>[0];
 for(const closed of [false,true]){
  const p=giveawayUpdatePayload(message,embed('Sorteio','Participantes: 8'),'123',closed),json=JSON.stringify(p);
  assert(!('embeds' in p));assert(json.includes('attachment://sorteio-nyvox.png'));assert(json.includes('Participantes: 8'));assert(json.includes('nyvox:join:123'));assert(json.includes('"disabled":'+closed));
 }
 const legacy={...message,flags:{has:()=>false},embeds:[]} as unknown as Parameters<typeof giveawayUpdatePayload>[0];
 assert('embeds' in giveawayUpdatePayload(legacy,embed('Sorteio','Antigo'),'123'));
});

test('painéis privados mantêm controles e arquivos disponíveis no container',()=>{
 const row=new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('x').setLabel('Abrir').setStyle(ButtonStyle.Primary));
 const p=privateTextPanel({content:'Projeto concluído',components:[row],files:[{name:'app.zip',attachment:Buffer.from('zip')}]});
 assert.equal(p.flags,MessageFlags.IsComponentsV2|MessageFlags.Ephemeral);assert(!('content' in p));assert(JSON.stringify(p.components).includes('attachment://app.zip'));assert.equal(componentText(p.components),'Projeto concluído');assert(p.files?.[0].attachment.equals(Buffer.from('zip')));
 const edit=v2Edit(containerPayload([embed('Teste','Texto')]));assert.equal(edit.content,null);assert.deepEqual(edit.embeds,[]);
});
