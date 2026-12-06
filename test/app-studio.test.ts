import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {APP_BLOCK_TYPES,parseAppSpec,appArchive,appHTML} from '../src/app-render.ts';
import {appPreviewUrl} from '../src/app-preview.ts';
import {gunzipSync} from 'node:zlib';
const raw={theme:'dark',accent:'#8844ff',summary:'Studio',style:{surface:'glass',layout:'grid',navigation:'tabs',radius:'large',density:'compact',font:'rounded',motion:false,header:'hero'},pages:[{title:'Início',description:'Teste',icon:'home',blocks:[{type:'tasks',title:'Tarefas',items:['Estudar']},{type:'progress',title:'Meta',goal:10,step:2,value:2},{type:'calculator',title:'Calculadora'},{type:'quiz',title:'Quiz',items:['A','B'],answer:1},{type:'notes',title:'Notas'}]},{title:'Outros',icon:'chart',blocks:[{type:'navigation',title:'Voltar',items:['Início']}]}]};
const spec=parseAppSpec(raw),draft={id:'studio-test',name:'Studio',icon:'',revision:1,spec};
const js=readFileSync(new URL('../site/app-runtime.js',import.meta.url),'utf8');
class Node{
 tag:string;children:Node[]=[];parent?:Node;attributes:Record<string,string>={};dataset:Record<string,string>={};style={setProperty(){}};className='';classList={toggle(){}};value:any='';checked=false;disabled=false;type='';max=1;min=0;step=1;text='';scrollTop=0;oninput?:()=>void;onchange?:()=>void;onsubmit?:(e:{preventDefault():void})=>void;onclick?:()=>void;handlers:Record<string,()=>void>={};
 constructor(tag:string){this.tag=tag;}
 set textContent(s:string){this.text=String(s);this.children=[];}
 get textContent():string{return this.text+this.children.map(c=>c.textContent).join('');}
 append(e:Node){e.parent=this;this.children.push(e);}
 prepend(e:Node){e.parent=this;this.children.unshift(e);}
 insertBefore(e:Node,other:Node){e.parent=this;this.children.splice(this.children.indexOf(other),0,e);}
 replaceChildren(){this.children=[];this.text='';}
 setAttribute(k:string,v:string){this.attributes[k]=v;}
 addEventListener(k:string,v:()=>void){this.handlers[k]=v;}
 closest(s:string):Node|undefined{return (s==='main'&&this.tag==='main')||(s==='.phone'&&this.className==='phone')?this:this.parent?.closest(s);}
 querySelector(s:string){return all(this).find(e=>s==='[aria-current="true"]'&&e.attributes['aria-current']==='true');}
 click(){this.handlers.click?.();this.onclick?.();}
 focus(){}
 scrollIntoView(){}
}
function all(n:Node):Node[]{return [n,...n.children.flatMap(all)];}
function harness(d=draft,storage=new Map<string,string>()){
 const body=new Node('body'),wrap=new Node('main'),header=new Node('header'),title=new Node('div'),root=new Node('div'),nav=new Node('nav');body.append(wrap);wrap.append(header);header.append(title);wrap.append(root);body.append(nav);
 const ids:Record<string,Node>={header,title,root,nav};
 const context={document:{body,title:'',getElementById:(id:string)=>ids[id],createElement:(tag:string)=>new Node(tag)},window:{scrollTo(){}},localStorage:{getItem:(key:string)=>storage.get(key)||null,setItem:(k:string,v:string)=>storage.set(k,v)},setInterval:()=>1,clearInterval(){}};
 runInNewContext(js+'\nstartApp(draft)',{...context,draft:d});return {body,root,nav,storage};
}
function button(root:Node,label:string){const b=all(root).find(n=>n.tag==='button'&&n.textContent===label);assert(b,'Missing '+label);return b;}
function card(root:Node,type:string){const b=all(root).find(n=>n.dataset.block===type);assert(b,'Missing '+type);return b;}
test('Studio accepts all 24 block types, limits options and preserves old specs',()=>{
 assert.equal(APP_BLOCK_TYPES.length,24);
 for(const type of APP_BLOCK_TYPES){const b=type==='quiz'?{type,title:type,items:['A','B'],answer:1}:{type,title:type};assert.equal(parseAppSpec({...raw,pages:[{title:'One',blocks:[b]}]}).pages[0].blocks[0].type,type);}
 assert.throws(()=>parseAppSpec({...raw,style:{surface:'url(evil)'}}));
 assert.throws(()=>parseAppSpec({...raw,pages:[{title:'A',blocks:[{type:'quiz',title:'Quiz',items:['A','B'],answer:3}]}]}));
 assert.throws(()=>parseAppSpec({...raw,pages:[{title:'A',blocks:[{type:'timer',title:'Timer',value:-1}]}]}));
 assert.equal(parseAppSpec({theme:'light',accent:'#abcdef',summary:'Old',pages:[{title:'A',blocks:[{type:'counter',title:'Old'}]}]}).style,undefined);
});
test('Studio render exercises every block without generated code',()=>{
 const blocks=APP_BLOCK_TYPES.map(type=>({type,title:type,items:type==='quiz'?['A','B']:type==='navigation'?['A']:['A|1','B|2'],...(type==='quiz'?{answer:0}:{})}));
 for(let i=0;i<blocks.length;i+=6){const d={...draft,spec:parseAppSpec({...raw,pages:[{title:'A',blocks:blocks.slice(i,i+6)}]})};const {root}=harness(d);for(const b of blocks.slice(i,i+6))card(root,b.type);}
 assert(!js.includes('eval('));assert(!js.includes('innerHTML'));
});
test('tasks, progress, calculator, quiz and notes are interactive and persist correctly',()=>{
 const {root,storage,nav}=harness();
 const tasks=card(root,'tasks'),field=all(tasks).find(x=>x.tag==='input'&&x.attributes['aria-label']==='Nova tarefa');assert(field);field.value='Nova';const form=all(tasks).find(x=>x.tag==='form');assert(form);form.onsubmit?.({preventDefault(){}});assert(tasks.textContent.includes('Nova'));
 const check=all(tasks).find(x=>x.type==='checkbox');assert(check);check.checked=true;check.onchange?.();assert(tasks.textContent.includes('1 de 2 concluídas'));button(tasks,'Concluídas').click();assert(!tasks.textContent.includes('Nova'));button(tasks,'Limpar concluídas').click();assert(tasks.textContent.includes('0 de 1 concluídas'));
 const progress=card(root,'progress');button(progress,'+').click();assert(progress.textContent.includes('40%'));
 const calc=card(root,'calculator');for(const key of ['2','+','3','='])button(calc,key).click();assert.equal(all(calc).find(x=>x.tag==='output')?.textContent,'5');
 const quiz=card(root,'quiz');button(quiz,'B').click();assert(quiz.textContent.includes('Resposta correta'));
 const notes=card(root,'notes'),area=all(notes).find(x=>x.tag==='textarea');assert(area);area.value='Teste local';area.oninput?.();assert(storage.size>0);
 button(nav,'▥Outros').click();assert(root.textContent.includes('Voltar'));button(root,'Início →').click();assert(card(root,'notes').textContent.includes('11 / 4000'));
 const next=harness(draft,storage);assert.equal(all(card(next.root,'notes')).find(x=>x.tag==='textarea')?.value,'Teste local');
});
test('Studio export and browser payload keep styling and source files',()=>{
 const d={...draft,spec:parseAppSpec({...raw,pages:[{title:'A',blocks:[{type:'metric',title:'Total',value:3,unit:'pts'}]}]})};
 const link=new URL(appPreviewUrl(d,1000));const payload=JSON.parse(gunzipSync(Buffer.from(link.hash.slice(4),'base64url')).toString());
 assert.equal(payload.d.spec.style.surface,'glass');assert.equal(payload.d.spec.pages[0].blocks[0].value,3);
 const zip=appArchive(d);for(const f of ['www/index.html','src/app-runtime.js','src/app-runtime.css','manifest.json'])assert(zip.includes(Buffer.from(f)));
 assert(appHTML(d).includes(js));
});

test('web preview validates the new schema and rejects unknown options',async()=>{
 const browser=readFileSync(new URL('../site/app-preview.js',import.meta.url),'utf8');
 const ctx={Blob,DecompressionStream,Uint8Array,atob,Date,URL,Error,JSON,Number,Array};
 const d={...draft,spec:parseAppSpec({...raw,pages:[{title:'A',blocks:[{type:'metric',title:'Total',value:3}]}]})};
 const url=new URL(appPreviewUrl(d,1000));
 const decode=runInNewContext(browser+'\ndecodePreview',ctx) as (hash:string,now:number)=>Promise<{spec:{style:{surface:string}}}>;
 assert.equal((await decode(url.hash,1000)).spec.style.surface,'glass');
 await assert.rejects(decode(url.hash,10000000));
});
