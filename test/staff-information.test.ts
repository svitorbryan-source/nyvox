import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MessageFlags} from 'discord.js';
import type {ButtonInteraction,Message} from 'discord.js';
import {staffInfoCommand,staffInfoInteraction,staffInfoCommandName,staffInfoPanel,punishmentInfoPanel,rolesInfoPanel,ROLE_GROUPS,PUNISHMENTS} from '../src/staff-information.ts';
import {isKnownPrefixCommand} from '../src/command-cleanup.ts';
import {PUBLIC_CATEGORIES} from '../src/help.ts';
import {teamUserIds} from '../src/owners.ts';
test('informações usa dois botões V2 e comando privado com ou sem acento',()=>{
 for(const cmd of ['.informações','. Informações','.informacoes','.INFORMAÇÕES']){assert(staffInfoCommandName(cmd));assert(isKnownPrefixCommand(cmd));}
 assert(!staffInfoCommandName('.informação'));assert(!PUBLIC_CATEGORIES.some(c=>c.items.some(i=>/informa/.test(i[0]))));
 const p=staffInfoPanel(),j=JSON.stringify(p.components);assert.equal(p.flags,MessageFlags.IsComponentsV2);assert(j.includes('Ver punição'));assert(j.includes('nyvox:staffinfo:punicoes'));assert(j.includes('nyvox:staffinfo:cargos'));
});
test('hierarquia inclui cargos reais e menciona somente os leaders',()=>{
 const ids=['111111111111111111','222222222222222222','333333333333333333'];
 const env={NYVOX_OWNER_HZ_ID:ids[0],NYVOX_OWNER_JK_ID:ids[1],NYVOX_OWNER_K4_ID:ids[2]};assert.deepEqual(teamUserIds(env),ids);
 const p=rolesInfoPanel(ids),j=JSON.stringify(p.components);
 for(const name of ['Helper','Suporte','Moderador','Head Moderador','Supervisor','Administrador','Overseer','Manager','Executive','Co-Leader','Leaders'])assert(j.includes(name));
 assert.equal(ROLE_GROUPS.reduce((count,g)=>count+g.roles.length,0),10);assert.equal((j.match(/<@\d+>/g)||[]).length,3);for(const id of ids)assert(j.includes('<@'+id+'>'));assert.deepEqual(p.allowedMentions.parse,[]);
 for(const old of ['Developer','Community Manager','Federal','Cupiditys','scripts','Infinity'])assert(!j.includes(old));
});
test('tabela é informativa, com escalonamento e limites de componentes',()=>{
 const p=punishmentInfoPanel(),j=p.components[0].toJSON(),s=JSON.stringify(j);assert.equal(PUNISHMENTS.length,4);
 for(const item of ['Infrações graves','Infrações moderadas','Infrações leves','Flood / spam','Off-topic','3h → 7h → 12h','Não aplique punições automaticamente'])assert(s.includes(item));
 assert(j.components.length<20);assert.equal(p.flags,MessageFlags.IsComponentsV2);assert.deepEqual(p.allowedMentions.parse,[]);
});

test('informações: erros de comando e de botão também usam containers V2',async()=>{
 const notices:unknown[]=[];
 const mock={content:'.informações',author:{id:'invalid',send:async(p:unknown)=>{notices.push(p);}}};
 assert(await staffInfoCommand(mock as unknown as Message<true>,()=>false,()=>{}));
 const notice=notices[0] as ReturnType<typeof staffInfoPanel>;
 assert.equal(notice.flags,MessageFlags.IsComponentsV2);assert(!('embeds' in notice));assert(!('content' in notice));
 assert.equal(notice.components[0].toJSON().type,17);
 const i={customId:'nyvox:staffinfo:cargos',inCachedGuild:()=>false,replied:false,deferred:false,reply:async(p:unknown)=>{notices.push(p);}};
 assert(await staffInfoInteraction(i as unknown as ButtonInteraction,()=>false));
 const reply=notices[1] as ReturnType<typeof staffInfoPanel>;
 assert.equal(reply.flags,MessageFlags.IsComponentsV2|MessageFlags.Ephemeral);assert(!('content' in reply));assert(!('embeds' in reply));assert.equal(reply.components[0].toJSON().type,17);
});

test('painéis de informações e respostas mantêm o visual neutro sem faixa lateral',()=>{
 for(const p of [staffInfoPanel(),punishmentInfoPanel(),rolesInfoPanel()]){
 const j=p.components[0].toJSON();assert.equal(j.type,17);assert.equal(j.accent_color,undefined);assert.equal(p.flags,MessageFlags.IsComponentsV2);
 }
});
