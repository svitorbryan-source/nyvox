import {test} from 'node:test';
import assert from 'node:assert/strict';
import {richPanel,richConfig,richArchive,richInteraction} from '../src/rich.ts';
import type {ButtonInteraction,ModalSubmitInteraction} from 'discord.js';
const app='123456789012345678';
test('rich panel exposes private configuration and instructions',()=>{const p=richPanel(false);assert.equal(p.files.length,0);const s=JSON.stringify(p.components.map(x=>x.toJSON()));for(const id of ['configure','guide','stop'])assert(s.includes('nyvox:rich:'+id));});
test('rich config validates public id, assets and HTTPS links',()=>{const c=richConfig(app,'Developing','Vexora','main\nsmall','Site | https://example.com');assert.equal(c.activity.largeImageKey,'main');assert.equal(c.activity.buttons[0].url,'https://example.com/');assert(c.timer);for(const args of [['token','Test','','',''],[app,'Test','','','Link | javascript:alert(1)'],[app,'Test','','a b',''],[app,'Test','','','Link | https://a:b@example.com']])assert.throws(()=>richConfig(args[0],args[1],args[2],args[3],args[4]));const zip=richArchive(c);assert(zip.includes(Buffer.from('presence.json')));assert(zip.includes(Buffer.from("transport:'ipc'")));assert(zip.includes(Buffer.from('discord-rpc')));assert(zip.includes(Buffer.from(app)));});
test('rich configuration is private and bound to requesting member',async()=>{const replies:any[]=[];const forms:any[]=[];const common={inGuild:()=>true,user:{id:'123'},applicationId:app,replied:false,deferred:false,reply:async(p:unknown)=>{replies.push(p);},showModal:async(p:unknown)=>{forms.push(p);}};await richInteraction({...common,customId:'nyvox:rich:configure',isButton:()=>true,isModalSubmit:()=>false} as unknown as ButtonInteraction);assert.equal(forms.length,1);assert.equal(forms[0].toJSON().custom_id,'nyvox:rich:submit:123');const submit={...common,customId:'nyvox:rich:submit:123',isButton:()=>false,isModalSubmit:()=>true,fields:{getTextInputValue:(k:string)=>k==='app'?app:''}};await richInteraction({...submit,user:{id:'999'}} as unknown as ModalSubmitInteraction);assert(JSON.stringify(replies[0].components).includes('Ação inválida.'));await richInteraction(submit as unknown as ModalSubmitInteraction);assert.equal(replies[1].flags,32832);assert.equal(replies[1].files[0].name,'nyvox-rich.zip');});

test('rich aceita duas URLs HTTPS públicas ou combina chave e URL',()=>{
 const first='https://cdn.example.com/large.png?size=1024';
 const second='https://cdn.example.com/small.gif';
 const config=richConfig(app,'Developing','Vexora',first+'\n'+second,'');
 assert.equal(config.activity.largeImageKey,first);
 assert.equal(config.activity.smallImageKey,second);
 assert.equal(richConfig(app,'Developing','Vexora','main\n'+second,'').activity.smallImageKey,second);
 assert(richArchive(config).includes(Buffer.from(first)));
 assert(richArchive(config).includes(Buffer.from(second)));
 for(const image of ['http://example.com/img.png','javascript:alert(1)','https://user:secret@example.com/img.png','data:image/png;base64,abc','https://','main\nsmall\nthird','https://example.com/'+ 'a'.repeat(513)])assert.throws(()=>richConfig(app,'Developing','Vexora',image,''),image);
});
