import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PermissionsBitField,PermissionFlagsBits as P} from 'discord.js';
import type {TextChannel,GuildMember} from 'discord.js';
import {staffPanelView,staffCategoryView,STAFF_CATEGORIES,StaffPanelStore,bannerExtension,privateStaffChannel} from '../src/staff-panel.ts';
import {isKnownPrefixCommand} from '../src/command-cleanup.ts';
test('central contém quatro categorias e comandos reais sem execução direta',()=>{
 const panel=staffPanelView(),json=JSON.stringify(panel.components[0].toJSON());
 assert.equal(panel.files.length,0);assert.equal(STAFF_CATEGORIES.length,4);
 for(const category of STAFF_CATEGORIES){assert(json.includes(category.id));assert(staffCategoryView(category.id).toJSON().fields?.length);}
 assert(JSON.stringify(staffCategoryView('punicoes')).includes('.punicaorapida'));assert.throws(()=>staffCategoryView('invalid'));assert(isKnownPrefixCommand('.painel staff'));
});
test('banner anexado persiste e não é compartilhado com outros servidores',()=>{
 const d=new StaffPanelStore(':memory:');try{const gif=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64');assert.equal(bannerExtension(gif),'gif');assert.equal(bannerExtension(Buffer.from('invalid')),undefined);d.save('g','c','m',{ext:'gif',data:gif});assert(d.current('g','c','m'));assert(!d.current('g','c','old'));assert(!d.banner('other'));assert.deepEqual(d.banner('g')?.data,gif);assert(JSON.stringify(staffPanelView(d.banner('g')).components[0].toJSON()).includes('attachment://noryx-staff.gif'));}finally{d.close();}
});
test('central recusa canal público ou sem permissões necessárias',()=>{
 const everyone={},me={} as GuildMember,allowed=P.ViewChannel|P.SendMessages|P.ReadMessageHistory|P.EmbedLinks;
 const channel=(publicView:boolean,bot:bigint)=>({guild:{roles:{everyone}},permissionsFor:(x:unknown)=>new PermissionsBitField(x===everyone?(publicView?P.ViewChannel:0n):bot)}) as unknown as TextChannel;
 assert(privateStaffChannel(channel(false,allowed),me));assert(!privateStaffChannel(channel(true,allowed),me));assert(!privateStaffChannel(channel(false,P.ViewChannel),me));
});
