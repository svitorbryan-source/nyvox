function startApp(data){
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
 data.spec.pages.forEach((p,i)=>{const b=btn(p.title,nav,()=>{page=i;draw();root.closest('main')?.scrollTo(0,0);window.scrollTo(0,0);});b.setAttribute('aria-current',String(i===page));});
}
draw();
}
