import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Script} from 'node:vm';
import {gunzipSync} from 'node:zlib';
import {appPreviewUrl} from '../src/app-preview.ts';
import {readFileSync} from 'node:fs';
import {parseAppSpec,appHTML,appArchive,appIcon,appName} from '../src/app-render.ts';
import {AppStore} from '../src/app-store.ts';
import {appBuilderPanel,appBuilderInteraction} from '../src/app-builder.ts';
import type {ButtonInteraction} from 'discord.js';
const raw={theme:'dark',accent:'#778899',summary:'Aplicativo de tarefas',pages:[{title:'Início',blocks:[{type:'tasks',title:'Tarefas',items:['Estudar']},{type:'notes',title:'Notas'},{type:'counter',title:'Total'}]}]};
test('schema allows only supported functions and rejects invalid data',()=>{
 const spec=parseAppSpec(raw);assert.equal(spec.pages[0].blocks[0].type,'tasks');
 assert.throws(()=>parseAppSpec({...raw,accent:'red;url(x)'}));assert.throws(()=>parseAppSpec({...raw,pages:[{title:'A',blocks:[{type:'script',title:'X'}]}]}));
 assert.throws(()=>appIcon('javascript:alert(1)'));assert.throws(()=>appIcon('https://user:pass@example.com/a.png'));assert.equal(appIcon('https://example.com/icon.png'),'https://example.com/icon.png');assert.throws(()=>appName(''));
});
test('preview and export share identical HTML, generated text cannot escape JSON script',()=>{
 const d={id:'abc',name:'</script><script>alert(1)</script>',icon:'',revision:1,spec:parseAppSpec(raw)};
 const html=appHTML(d);assert(!html.includes(d.name));assert(html.includes('\\\\u003c/script')||html.includes('\\u003c/script'));assert(html.includes('textContent'));assert(html.includes('localStorage'));assert(html.includes('Content-Security-Policy'));
 const script=html.match(/<script>([\s\S]+)<\/script>/)?.[1];assert(script);assert.doesNotThrow(()=>new Script(script));
 const zip=appArchive(d);assert(zip.includes(Buffer.from(html)));assert(zip.includes(Buffer.from('capacitor.config.json')));assert(zip.includes(Buffer.from('www/index.html')));
});
test('drafts are private to guild and actor, persistent revisions reject stale controls',()=>{
 const s=new AppStore(':memory:');try{const p=s.create('g','u','App','',parseAppSpec(raw));assert(!s.get('g','other',p.id));assert(!s.get('other','u',p.id));assert.equal(s.list('g','u').length,1);assert.equal(s.revise('g','u',p.id,1,'App 2','',p.spec).revision,2);assert.throws(()=>s.revise('g','u',p.id,1,'Stale','',p.spec));assert(!s.remove('g','other',p.id,2));assert(!s.remove('g','u',p.id,1));assert(s.remove('g','u',p.id,2));for(let j=0;j<3;j++)s.create('g','u','App '+j,'',p.spec);assert.throws(()=>s.create('g','u','four','',p.spec));}finally{s.close();}
});
test('panel has artwork and interaction rejects another member',async()=>{
 const p=appBuilderPanel();assert.equal(p.files.length,1);assert(JSON.stringify(p.components.map(c=>c.toJSON())).includes('nyvox:app:create'));
 const s=new AppStore(':memory:');const replies:any[]=[];try{const d=s.create('g','u','App','',parseAppSpec(raw));const mock={customId:'nyvox:app:export:u:'+d.id+':1',guildId:'g',inGuild:()=>true,user:{id:'other'},isButton:()=>true,isModalSubmit:()=>false,isStringSelectMenu:()=>false,reply:async(x:unknown)=>{replies.push(x);}};assert(await appBuilderInteraction(mock as unknown as ButtonInteraction,s));assert.equal(replies[0].flags,64);assert(!replies[0].files);mock.user.id='u';await appBuilderInteraction(mock as unknown as ButtonInteraction,s);assert.equal(replies[1].files[0].name,'nyvox-app.zip');}finally{s.close();}
});

test('preview link is self-contained, compressed and opens the shared runtime',()=>{
 const d={id:'123-abc',name:'Vexox',icon:'',revision:1,spec:parseAppSpec(raw)};
 const url=new URL(appPreviewUrl(d,1000));assert.equal(url.pathname,'/app-preview.html');assert.equal(url.search,'');
 const payload=JSON.parse(gunzipSync(Buffer.from(url.hash.slice(4),'base64url')).toString());assert.equal(payload.d.name,'Vexox');assert.deepEqual(payload.d.spec.pages,d.spec.pages);assert.equal(payload.t,1000);
 const js=readFileSync(new URL('../site/app-runtime.js',import.meta.url),'utf8');assert(appHTML(d).includes(js));
 assert.doesNotThrow(()=>new Script(js));assert(url.href.length<=1800);
});
