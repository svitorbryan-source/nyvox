import {RuleError} from './economy.ts';
import {projectZip} from './project-zip.ts';
import {readFileSync} from 'node:fs';

export const APP_BLOCK_TYPES=["text","list","checklist","notes","counter","tasks","progress","metric","chart","calculator","timer","form","quiz","accordion","flashcards","budget","rating","search","table","toggle","slider","calendar","navigation","habits"] as const;
export const APP_ICONS=['home','tasks','chart','notes','star','calendar','wallet','settings','book','search','clock','grid'] as const;
export type AppStyle={surface?:'soft'|'outline'|'flat'|'glass';layout?:'stack'|'grid';navigation?:'bottom'|'tabs';radius?:'small'|'medium'|'large';density?:'compact'|'comfortable';font?:'system'|'rounded'|'mono';motion?:boolean;header?:'simple'|'hero'};
export type Block={type:typeof APP_BLOCK_TYPES[number];title:string;text:string;items:string[];value?:number;goal?:number;step?:number;unit?:string;answer?:number;tone?:'normal'|'accent'|'success'|'warning'};
export type AppSpec={theme:'dark'|'light';accent:string;summary:string;style?:AppStyle;pages:{title:string;description?:string;icon?:typeof APP_ICONS[number];blocks:Block[]}[]};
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
function option<T extends string>(x:unknown,allowed:readonly T[]):T|undefined{
 if(x===undefined)return undefined;
 if(typeof x!=='string'||!allowed.includes(x as T))throw new RuleError('Opção visual ou de componente inválida.');
 return x as T;
}
function number(x:unknown,min:number,max:number){if(x===undefined)return undefined;if(typeof x!=='number'||!Number.isFinite(x)||x<min||x>max)throw new RuleError('Valor numérico inválido.');return x;}
function parseStyle(x:unknown):AppStyle|undefined{
 if(x===undefined)return undefined;const s=obj(x);
 if(s.motion!==undefined&&typeof s.motion!=='boolean')throw new RuleError('Animação inválida.');
 return {surface:option(s.surface,['soft','outline','flat','glass']),layout:option(s.layout,['stack','grid']),navigation:option(s.navigation,['bottom','tabs']),radius:option(s.radius,['small','medium','large']),density:option(s.density,['compact','comfortable']),font:option(s.font,['system','rounded','mono']),motion:s.motion as boolean|undefined,header:option(s.header,['simple','hero'])};
}
export function parseAppSpec(raw:unknown):AppSpec{
 const p=obj(raw);
 if(p.theme!=='dark'&&p.theme!=='light'||typeof p.accent!=='string'||!/^#[0-9a-f]{6}$/i.test(p.accent)||!Array.isArray(p.pages)||p.pages.length<1||p.pages.length>6)throw new RuleError('A IA não retornou um aplicativo compatível. Tente uma descrição mais simples.');
 const pages=p.pages.map(v=>{const page=obj(v);if(!Array.isArray(page.blocks)||page.blocks.length<1||page.blocks.length>6)throw new RuleError('Use até seis blocos por tela.');
  return {title:str(page.title,28),...(page.description===undefined?{}:{description:str(page.description,160,false)}),...(page.icon===undefined?{}:{icon:option(page.icon,APP_ICONS)}),blocks:page.blocks.map((b):Block=>{const block=obj(b);const type=option(block.type,APP_BLOCK_TYPES);if(!type)throw new RuleError('Recurso não suportado nesta versão do App Builder.');
   const items=block.items??[];if(!Array.isArray(items)||items.length>10)throw new RuleError('Use até dez itens iniciais por bloco.');
   const value=number(block.value,-999999,999999),goal=number(block.goal,1,999999),step=number(block.step,0.01,999999),answer=number(block.answer,0,9);
   if(answer!==undefined&&(!Number.isInteger(answer)||answer>=items.length))throw new RuleError('Resposta de quiz inválida.');
   if(type==='quiz'&&(items.length<2||answer===undefined))throw new RuleError('Quiz precisa de alternativas e resposta válida.');
   if(type==='timer'&&value!==undefined&&(value<1||value>86400))throw new RuleError('Temporizador deve ter entre 1 e 86400 segundos.');
   const out:Block={type,title:str(block.title,64),text:str(block.text??'',280,false),items:items.map(x=>str(x,100))};
   if(value!==undefined)out.value=value;if(goal!==undefined)out.goal=goal;if(step!==undefined)out.step=step;if(answer!==undefined)out.answer=answer;
   if(block.unit!==undefined)out.unit=str(block.unit,16,false);if(block.tone!==undefined)out.tone=option(block.tone,['normal','accent','success','warning']);
   return out;
  })};
 });
 const style=parseStyle(p.style);
 const spec:AppSpec={theme:p.theme,accent:p.accent,summary:str(p.summary,220),pages,...(style?{style}:{})};
 if(Buffer.byteLength(JSON.stringify(spec))>18000)throw new RuleError('Projeto grande demais. Reduza os textos.');
 return spec;
}
const CSS=readFileSync(new URL('../site/app-runtime.css',import.meta.url),'utf8');
const SCRIPT=readFileSync(new URL('../site/app-runtime.js',import.meta.url),'utf8')+"\nstartApp(JSON.parse(document.getElementById('app-data').textContent));";
export function appHTML(d:AppDraft){
 // AI output is data, never markup or executable script. Escape HTML script boundaries.
 const data=JSON.stringify(d).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
 return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; script-src &#39;unsafe-inline&#39;; style-src &#39;unsafe-inline&#39;; img-src https:; connect-src &#39;none&#39;; object-src &#39;none&#39;; base-uri &#39;none&#39;; form-action &#39;none&#39;"><title>Meu aplicativo</title><style>'+CSS+'</style></head><body><main class="wrap"><header id="header"><div id="title"></div></header><div id="root"></div></main><nav id="nav" aria-label="Navegação"></nav><script type="application/json" id="app-data">'+data+'</script><script>'+SCRIPT+'</script></body></html>';
}
export function appArchive(d:AppDraft){
 const config={appId:'com.nyvox.app'+d.id.replace(/-/g,''),appName:d.name,webDir:'www'};
 return projectZip([{path:'www/index.html',content:appHTML(d)},{path:'app.json',content:JSON.stringify(d,null,2)},{path:'package.json',content:JSON.stringify({name:'nyvox-app',version:'1.0.0',private:true},null,2)},{path:'capacitor.config.json',content:JSON.stringify(config,null,2)},{path:'README.md',content:'# Projeto Nyvox App Builder\nAbra www/index.html em um navegador para testar. O aplicativo usa armazenamento local quando disponível. A imagem externa exige conexão e pode expirar. Não há backend, contas, pagamentos ou integrações nativas nesta versão.\n\n## Android\nEm um ambiente com Node.js e Android Studio configurados, execute npm install @capacitor/core @capacitor/android e npm install -D @capacitor/cli. Depois execute npx cap add android, npx cap sync e npx cap open android. Compile pelo Android Studio. O ícone informado aparece dentro do app; configure o ícone de instalação no projeto Android. Consulte https://capacitorjs.com/docs/android. Nenhum APK compilado está incluso.\n'},{path:'src/app-runtime.js',content:readFileSync(new URL('../site/app-runtime.js',import.meta.url),'utf8')},{path:'src/app-runtime.css',content:CSS},{path:'manifest.json',content:JSON.stringify({name:d.name,short_name:d.name.slice(0,24),display:'standalone',start_url:'www/index.html',theme_color:d.spec.accent},null,2)}],128000);
}
