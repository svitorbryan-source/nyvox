import {RuleError} from './economy.ts';
import {projectZip} from './project-zip.ts';

export type Block={type:'text'|'list'|'checklist'|'notes'|'counter'|'tasks';title:string;text:string;items:string[]};
export type AppSpec={theme:'dark'|'light';accent:string;summary:string;pages:{title:string;blocks:Block[]}[]};
export type AppDraft={id:string;name:string;icon:string;spec:AppSpec;revision:number};
const secret=/\b(?:mfa\.[\w-]{20,}|[\w-]{24,}\.[\w-]{6,}\.[\w-]{20,}|sk-[\w-]{20,}|gsk_[\w-]{20,})\b/i;
function str(value:unknown,max:number,required=true){
 if(typeof value!=='string'||value.length>max||required&&!value.trim()||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)||secret.test(value))throw new RuleError('Dados inválidos. Não inclua credenciais ou dados sensíveis.');
 return value.trim();
}
function obj(x:unknown):Record<string,unknown>{if(!x||typeof x!=='object'||Array.isArray(x))throw new RuleError('Estrutura de aplicativo inválida.');return x as Record<string,unknown>;}
export function appName(x:unknown){return str(x,60);}
export function appIcon(x:unknown){
 const s=str(x,500,false);if(!s)return '';
 let u:URL;try{u=new URL(s);}catch{throw new RuleError('Use um link HTTPS público da imagem.');}
 if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||u.hash||/\b(?:token|key|password|secret|signature)=/i.test(u.search))throw new RuleError('Use um link HTTPS público sem credenciais.');
 return u.href;
}
export function parseAppSpec(raw:unknown):AppSpec{
 const p=obj(raw);
 if(p.theme!=='dark'&&p.theme!=='light'||typeof p.accent!=='string'||!/^#[0-9a-f]{6}$/i.test(p.accent)||!Array.isArray(p.pages)||p.pages.length<1||p.pages.length>5)throw new RuleError('A IA não retornou um aplicativo compatível. Tente uma descrição mais simples.');
 const pages=p.pages.map(v=>{const page=obj(v);if(!Array.isArray(page.blocks)||page.blocks.length<1||page.blocks.length>5)throw new RuleError('Use até cinco blocos por tela.');
  return {title:str(page.title,28),blocks:page.blocks.map((b):Block=>{const block=obj(b);const type=block.type;if(type!=='text'&&type!=='list'&&type!=='checklist'&&type!=='notes'&&type!=='counter'&&type!=='tasks')throw new RuleError('Recurso não suportado nesta versão do App Builder.');
   const items=block.items??[];if(!Array.isArray(items)||items.length>8)throw new RuleError('Use até oito itens iniciais por bloco.');
   return {type,title:str(block.title,64),text:str(block.text??'',280,false),items:items.map(x=>str(x,100))};
  })};
 });
 return {theme:p.theme,accent:p.accent,summary:str(p.summary,220),pages};
}
const CSS='*{box-sizing:border-box}body{margin:0;font:16px system-ui,sans-serif;background:var(--bg);color:var(--fg)}.wrap{max-width:620px;margin:auto;padding:24px 16px 100px}header{display:flex;align-items:center;gap:12px;margin:8px 0 26px}header img{width:48px;height:48px;border-radius:15px;object-fit:cover}h1{font-size:24px;margin:0;overflow-wrap:anywhere}h2{font-size:20px;margin:0 0 18px}h3{font-size:16px;margin:0 0 10px}p{line-height:1.5;overflow-wrap:anywhere}section{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px;margin:0 0 14px}button,input,textarea{font:inherit;color:inherit}button{border:1px solid var(--line);background:var(--card);border-radius:12px;padding:10px 14px;cursor:pointer}button[aria-current=true]{border-color:var(--accent);box-shadow:inset 0 -3px var(--accent)}button:focus-visible,input:focus-visible,textarea:focus-visible{outline:2px solid var(--accent)}textarea,input[type=text]{background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:12px;width:100%;min-width:0}textarea{min-height:120px;resize:vertical}.row{display:flex;gap:8px;align-items:center;margin:8px 0}.row span{flex:1;overflow-wrap:anywhere}.row input[type=checkbox]{accent-color:var(--accent);width:20px;height:20px}.counter{font-size:32px;font-weight:700;text-align:center;flex:1}nav{position:fixed;bottom:0;left:0;right:0;display:flex;gap:6px;padding:10px 10px max(12px,env(safe-area-inset-bottom));background:var(--bg);border-top:1px solid var(--line);justify-content:center;overflow-x:auto}nav button{flex:0 1 114px;min-width:65px;font-size:12px;padding:10px 6px;overflow-wrap:anywhere}ul{padding-left:20px;line-height:1.6}li{overflow-wrap:anywhere}.muted{opacity:.7;font-size:13px}';
const SCRIPT=`
const data=JSON.parse(document.getElementById('app-data').textContent);
const root=document.getElementById('root'),nav=document.getElementById('nav');
const storageKey='nyvox-app-'+data.id+'-'+data.revision;
let saved={},page=0;
try{const stored=JSON.parse(localStorage.getItem(storageKey)||'{}');if(stored&&typeof stored==='object'&&!Array.isArray(stored))saved=stored;}catch{}
function save(key,value){saved[key]=value;try{localStorage.setItem(storageKey,JSON.stringify(saved));}catch{}}
function el(tag,text,parent){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(parent)parent.append(e);return e;}
function btn(text,parent,action){const b=el('button',text,parent);b.type='button';b.addEventListener('click',action);return b;}
const theme=data.spec.theme==='dark'?['#101114','#1b1d23','#f5f5f7','#383a41']:['#f5f6f8','#ffffff','#171922','#dfe1e6'];
['bg','card','fg','line'].forEach((key,i)=>document.documentElement.style.setProperty('--'+key,theme[i]));
document.documentElement.style.setProperty('--accent',data.spec.accent);
document.title=data.name;el('h1',data.name,document.getElementById('title'));
if(data.icon){const img=el('img',undefined,document.getElementById('header'));img.alt='';img.referrerPolicy='no-referrer';img.src=data.icon;img.addEventListener('error',()=>img.remove());document.getElementById('header').prepend(img);}
function draw(){
 root.replaceChildren();nav.replaceChildren();
 const current=data.spec.pages[page];el('h2',current.title,root);
 current.blocks.forEach((b,i)=>{
  const key=page+':'+i,card=el('section',undefined,root);el('h3',b.title,card);if(b.text)el('p',b.text,card);
  if(b.type==='list'){const list=el('ul',undefined,card);b.items.forEach(x=>el('li',x,list));}
  if(b.type==='checklist'){b.items.forEach((x,j)=>{const row=el('label',undefined,card);row.className='row';const c=el('input',undefined,row);c.type='checkbox';c.checked=saved[key+':'+j]===true;c.onchange=()=>save(key+':'+j,c.checked);el('span',x,row);});}
  if(b.type==='notes'){const area=el('textarea',undefined,card);area.setAttribute('aria-label',b.title);area.placeholder='Escreva aqui';area.maxLength=4000;area.value=typeof saved[key]==='string'?saved[key]:'';area.oninput=()=>save(key,area.value);}
  if(b.type==='counter'){const row=el('div',undefined,card);row.className='row';let n=Number.isSafeInteger(saved[key])?saved[key]:0;btn('−',row,()=>{n=Math.max(-999999,n-1);save(key,n);value.textContent=String(n);});const value=el('span',String(n),row);value.className='counter';btn('+',row,()=>{n=Math.min(999999,n+1);save(key,n);value.textContent=String(n);});}
  if(b.type==='tasks'){let tasks=Array.isArray(saved[key])?saved[key].filter(t=>t&&typeof t.text==='string').slice(0,100):b.items.map(text=>({text,done:false}));const list=el('div',undefined,card);
   function tasksDraw(){list.replaceChildren();tasks.forEach((t,j)=>{const row=el('div',undefined,list);row.className='row';const c=el('input',undefined,row);c.type='checkbox';c.checked=!!t.done;c.setAttribute('aria-label',t.text);c.onchange=()=>{t.done=c.checked;save(key,tasks);};el('span',t.text,row);btn('Remover',row,()=>{tasks.splice(j,1);save(key,tasks);tasksDraw();});});}
   const form=el('form',undefined,card);form.className='row';const input=el('input',undefined,form);input.type='text';input.placeholder='Novo item';input.maxLength=100;input.setAttribute('aria-label','Novo item');const add=el('button','Adicionar',form);add.type='submit';form.onsubmit=e=>{e.preventDefault();const text=input.value.trim();if(!text||tasks.length>=100)return;tasks.push({text,done:false});save(key,tasks);input.value='';tasksDraw();};tasksDraw();
  }
 });
 data.spec.pages.forEach((p,i)=>{const b=btn(p.title,nav,()=>{page=i;draw();window.scrollTo(0,0);});b.setAttribute('aria-current',String(i===page));});
}
draw();
`;
export function appHTML(d:AppDraft){
 // AI output is data, never markup or executable script. Escape HTML script boundaries.
 const data=JSON.stringify(d).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
 return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; script-src &#39;unsafe-inline&#39;; style-src &#39;unsafe-inline&#39;; img-src https:; connect-src &#39;none&#39;; object-src &#39;none&#39;; base-uri &#39;none&#39;; form-action &#39;none&#39;"><title>Meu aplicativo</title><style>'+CSS+'</style></head><body><main class="wrap"><header id="header"><div id="title"></div></header><div id="root"></div></main><nav id="nav" aria-label="Navegação"></nav><script type="application/json" id="app-data">'+data+'</script><script>'+SCRIPT+'</script></body></html>';
}
export function appArchive(d:AppDraft){
 const config={appId:'com.nyvox.app'+d.id.replace(/-/g,''),appName:d.name,webDir:'www'};
 return projectZip([{path:'www/index.html',content:appHTML(d)},{path:'app.json',content:JSON.stringify(d,null,2)},{path:'package.json',content:JSON.stringify({name:'nyvox-app',version:'1.0.0',private:true},null,2)},{path:'capacitor.config.json',content:JSON.stringify(config,null,2)},{path:'README.md',content:'# Projeto Nyvox App Builder\nAbra www/index.html em um navegador para testar. O aplicativo usa armazenamento local quando disponível. A imagem externa exige conexão e pode expirar. Não há backend, contas, pagamentos ou integrações nativas nesta versão.\n\n## Android\nEm um ambiente com Node.js e Android Studio configurados, execute npm install @capacitor/core @capacitor/android e npm install -D @capacitor/cli. Depois execute npx cap add android, npx cap sync e npx cap open android. Compile pelo Android Studio. O ícone informado aparece dentro do app; configure o ícone de instalação no projeto Android. Consulte https://capacitorjs.com/docs/android. Nenhum APK compilado está incluso.\n'}]);
}
