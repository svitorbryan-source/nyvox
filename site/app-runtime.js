/* Nyvox Studio: render only validated declarative data, never generated HTML or JS. */
function startApp(data){
 const root=document.getElementById('root'),nav=document.getElementById('nav'),header=document.getElementById('header'),title=document.getElementById('title');
 const surface=root.closest('.phone')||document.body,wrap=root.closest('main');
 const storageKey='nyvox-app-'+data.id+'-'+data.revision;
 let saved={},page=0,cleanup=[],storageAvailable=true;
 try{const stored=JSON.parse(localStorage.getItem(storageKey)||'{}');if(stored&&typeof stored==='object'&&!Array.isArray(stored))saved=stored;}catch{storageAvailable=false;}
 function save(key,value){saved[key]=value;try{localStorage.setItem(storageKey,JSON.stringify(saved));}catch{storageAvailable=false;}}
 function el(tag,text,parent,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;if(parent)parent.append(e);return e;}
 function btn(text,parent,action,cls){const b=el('button',text,parent,cls);b.type='button';b.addEventListener('click',action);return b;}
 function input(parent,label,type='text'){const e=el('input',undefined,parent);e.type=type;e.setAttribute('aria-label',label);if(type==='text'){e.maxLength=100;e.placeholder=label;}return e;}
 function status(parent,text=''){const e=el('p',text,parent,'ny-status');e.setAttribute('role','status');return e;}
 function row(parent){return el('div',undefined,parent,'row');}
 function limit(n,min,max){return Math.max(min,Math.min(max,n));}
 function numeric(n,fallback=0){return typeof n==='number'&&Number.isFinite(n)?n:fallback;}
 function rounded(n){return Math.round(n*100)/100;}
 function formatted(n){return new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(n);}
 function pair(s){const at=s.indexOf('|');return at<0?[s,'']:[s.slice(0,at).trim(),s.slice(at+1).trim()];}
 function localDay(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
 const icons={home:'⌂',tasks:'✓',chart:'▥',notes:'≡',star:'☆',calendar:'▦',wallet:'▤',settings:'⚙',book:'▣',search:'⌕',clock:'◷',grid:'▦'};
 const style=data.spec.style||{};
 const theme=data.spec.theme==='dark'?['#101114','#1b1d23','#f5f5f7','#383a41']:['#f5f6f8','#ffffff','#171922','#dfe1e6'];
 ['bg','card','fg','line'].forEach((key,i)=>surface.style.setProperty('--'+key,theme[i]));
 surface.style.setProperty('--accent',data.spec.accent);
 for(const [key,value,allowed] of [
 ['surface',style.surface,['soft','outline','flat','glass']],['layout',style.layout,['stack','grid']],['navigation',style.navigation,['bottom','tabs']],['radius',style.radius,['small','medium','large']],['density',style.density,['compact','comfortable']],['font',style.font,['system','rounded','mono']],['header',style.header,['simple','hero']]]){if(allowed.includes(value))surface.dataset[key]=value;}
 surface.dataset.motion=style.motion===false?'off':'on';surface.dataset.theme=data.spec.theme;
 document.title=data.name;title.replaceChildren();el('h1',data.name,title);
 if(data.icon){const img=el('img',undefined,header);img.alt='';img.referrerPolicy='no-referrer';img.src=data.icon;img.addEventListener('error',()=>img.remove());header.prepend(img);}
 function meter(parent,n,max){
  const p=el('progress',undefined,parent,'ny-progress');p.max=Math.max(1,max);p.value=limit(n,0,p.max);return p;
 }
 function go(i){if(!Number.isInteger(i)||i<0||i>=data.spec.pages.length)return;page=i;draw();if(wrap)wrap.scrollTop=0;if(surface===document.body)window.scrollTo?.(0,0);nav.querySelector('[aria-current="true"]')?.scrollIntoView?.({block:'nearest',inline:'nearest'});}
 function empty(parent,message='Nenhum item.'){return el('p',message,parent,'muted');}
 function listBlock(b,key,card,searchable){
  const list=el('ul',undefined,card,'ny-list');let q='';
  function render(){list.replaceChildren();const items=b.items.filter(x=>x.toLowerCase().includes(q));for(const x of items)el('li',x,list);if(!items.length)el('li','Nenhum resultado.',list,'muted');}
  if(searchable){const field=input(card,'Buscar');card.insertBefore(field,list);field.oninput=()=>{q=field.value.trim().toLowerCase();render();};}
  render();
 }
 function checkBlock(b,key,card,daily){
  const day=daily?localDay():'',prefix=key+(daily?':daily':'');
  if(daily)el('p','Hábitos de '+day,card,'muted');
  const info=status(card),p=meter(card,0,b.items.length||1),list=el('div',undefined,card);
  const previous=daily?(saved[prefix]?.day===day?saved[prefix].values:undefined):saved[prefix];
  let values=Array.isArray(previous)?previous.slice(0,b.items.length).map(x=>x===true):b.items.map((_,j)=>!daily&&saved[key+':'+j]===true);
  function persist(){save(prefix,daily?{day,values}:values);}
  values=b.items.map((_,j)=>values[j]===true);
  function update(){const n=values.filter(Boolean).length;info.textContent=n+' de '+b.items.length+' concluídos';p.value=n;}
  for(const [j,x] of b.items.entries()){const label=el('label',undefined,list,'row ny-check');const c=input(label,x,'checkbox');c.checked=values[j];const s=el('span',x,label);s.classList.toggle('done',c.checked);c.onchange=()=>{values[j]=c.checked;s.classList.toggle('done',c.checked);persist();update();};}
  if(!b.items.length)empty(list);btn('Desmarcar todos',card,()=>{values=b.items.map(()=>false);persist();if(!daily)for(let j=0;j<b.items.length;j++)delete saved[key+':'+j];draw();},'ny-quiet');update();
 }
 function taskBlock(b,key,card){
  let tasks=Array.isArray(saved[key])?saved[key].filter(t=>t&&typeof t.text==='string').slice(0,100).map(t=>({text:t.text.slice(0,100),done:!!t.done})):b.items.map(text=>({text,done:false}));
  let filter='all',query='';
  const info=status(card),p=meter(card,0,1),filters=row(card),search=input(card,'Buscar tarefas'),list=el('div',undefined,card),form=el('form',undefined,card,'row'),field=input(form,'Nova tarefa'),add=el('button','Adicionar',form,'ny-primary');add.type='submit';
  const filterButtons=[['all','Todas'],['open','Pendentes'],['done','Concluídas']].map(([id,label])=>[id,btn(label,filters,()=>{filter=id;render();},'ny-chip')]);
  const clear=btn('Limpar concluídas',card,()=>{tasks=tasks.filter(t=>!t.done);save(key,tasks);render();},'ny-quiet');
  function render(){const n=tasks.filter(t=>t.done).length;info.textContent=n+' de '+tasks.length+' concluídas';p.max=Math.max(1,tasks.length);p.value=n;clear.disabled=n===0;list.replaceChildren();for(const [id,button] of filterButtons)button.setAttribute('aria-pressed',String(filter===id));let shown=0;
   tasks.forEach((t,j)=>{if(filter==='open'&&t.done||filter==='done'&&!t.done||!t.text.toLowerCase().includes(query))return;shown++;const r=row(list),c=input(r,t.text,'checkbox');c.checked=t.done;el('span',t.text,r,t.done?'done':'');c.onchange=()=>{t.done=c.checked;save(key,tasks);render();};const remove=btn('×',r,()=>{tasks.splice(j,1);save(key,tasks);render();},'ny-icon');remove.setAttribute('aria-label','Remover '+t.text);});
   if(!shown)empty(list,tasks.length?'Nenhuma tarefa neste filtro.':'Adicione sua primeira tarefa.');
  }
  search.oninput=()=>{query=search.value.trim().toLowerCase();render();};form.onsubmit=e=>{e.preventDefault();const text=field.value.trim();if(!text||tasks.length>=100)return;tasks.push({text,done:false});save(key,tasks);field.value='';render();field.focus();};render();
 }
 function counterBlock(b,key,card,progress){
  const initial=numeric(b.value),goal=Math.max(1,numeric(b.goal,100)),step=Math.max(.01,numeric(b.step,1));
  let n=limit(numeric(saved[key],initial),progress?0:-999999,progress?goal:999999);
  const output=el('div',undefined,card,'ny-number'),p=progress?meter(card,n,goal):null,info=status(card),r=row(card);
  function update(){output.textContent=formatted(n)+(b.unit?' '+b.unit:'');if(p)p.value=n;info.textContent=progress?Math.round(n/goal*100)+'% · Meta '+formatted(goal):'Passo '+formatted(step);}
  function change(v){n=limit(rounded(v),progress?0:-999999,progress?goal:999999);save(key,n);update();}
  btn('−',r,()=>change(n-step));btn('Reiniciar',r,()=>change(initial),'ny-quiet');btn('+',r,()=>change(n+step),'ny-primary');update();
 }
 function notesBlock(b,key,card){
  const area=el('textarea',undefined,card);area.setAttribute('aria-label',b.title);area.placeholder='Escreva aqui';area.maxLength=4000;area.value=typeof saved[key]==='string'?saved[key].slice(0,4000):'';
  const info=status(card);function update(){info.textContent=area.value.length+' / 4000 caracteres · '+(storageAvailable?'salvo neste dispositivo':'apenas nesta sessão');}
  area.oninput=()=>{save(key,area.value);update();};btn('Limpar nota',card,()=>{area.value='';save(key,'');update();},'ny-quiet');update();
 }
 function chartBlock(b,key,card){const entries=b.items.map(pair).map(([label,v])=>[label,v!==''?Number(v):NaN]).filter(([label,v])=>label&&Number.isFinite(v)&&v>=0&&v<=999999);const max=Math.max(1,...entries.map(x=>x[1]));for(const [label,v] of entries){const r=row(card);el('span',label,r);el('strong',formatted(v)+(b.unit?' '+b.unit:''),r);meter(card,v,max);}if(!entries.length)empty(card,'Nenhum dado numérico válido.');}
 function calculator(card){
  let a=null,op='',entry='0',fresh=true;
  const display=el('output','0',card,'ny-calculation');display.setAttribute('aria-live','polite');const grid=el('div',undefined,card,'ny-keypad');
  function show(){display.textContent=entry;}
  function compute(){const b=Number(entry);if(a===null||!op||!Number.isFinite(b))return;const v=op==='+'?a+b:op==='−'?a-b:op==='×'?a*b:b===0?NaN:a/b;entry=Number.isFinite(v)?String(Number(v.toPrecision(10))):'Erro';a=null;op='';fresh=true;}
  function tap(k){if(k==='AC'){a=null;op='';entry='0';fresh=true;}else if(k==='⌫'){if(!fresh)entry=entry.slice(0,-1)||'0';}else if(['+','−','×','÷'].includes(k)){if(op&&!fresh)compute();const n=Number(entry);if(!Number.isFinite(n)){entry='0';a=0;}else a=n;op=k;fresh=true;}else if(k==='='){compute();}else if(k==='.'){if(fresh||entry==='Erro'){entry='0.';fresh=false;}else if(!entry.includes('.'))entry+='.';}else{if(fresh||entry==='0'||entry==='Erro'){entry=k;fresh=false;}else if(entry.length<12)entry+=k;}show();}
  for(const k of ['AC','⌫','÷','×','7','8','9','−','4','5','6','+','1','2','3','=','0','.'])btn(k,grid,()=>tap(k),k==='='?'ny-primary':'');
 }
 function timerBlock(b,key,card){
  const initial=limit(Math.round(numeric(b.value,300)),1,86400),old=saved[key]&&typeof saved[key]==='object'?saved[key]:{};
  let remaining=limit(Math.round(numeric(old.remaining,initial)),0,initial),end=numeric(old.end);
  const output=el('div',undefined,card,'ny-number'),p=meter(card,remaining,initial),info=status(card),r=row(card);
  const start=btn('Iniciar',r,()=>{if(remaining<=0)remaining=initial;if(!end){end=Date.now()+remaining*1000;persist();tick();}},'ny-primary');
  const pause=btn('Pausar',r,()=>{tick();end=0;persist();tick();});
  btn('Reiniciar',r,()=>{remaining=initial;end=0;persist();tick();},'ny-quiet');
  function persist(){save(key,{remaining,end});}
  function tick(){if(end){remaining=limit(Math.ceil((end-Date.now())/1000),0,initial);if(remaining===0){end=0;persist();}}const h=Math.floor(remaining/3600),m=Math.floor(remaining/60)%60,s=remaining%60;output.textContent=(h?String(h)+':':'')+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');p.value=remaining;info.textContent=remaining===0?'Tempo concluído.':end?'Em execução':'Pausado';start.disabled=!!end;pause.disabled=!end;}
  tick();const interval=setInterval(tick,250);cleanup.push(()=>clearInterval(interval));
 }
 function formBlock(b,key,card){const form=el('form',undefined,card),fields=[];const values=Array.isArray(saved[key])?saved[key]:[];for(const [j,label] of b.items.entries()){const l=el('label',label,form,'ny-field'),e=input(l,label);e.value=typeof values[j]==='string'?values[j].slice(0,100):'';fields.push(e);}const info=status(card,'Dados de teste ficam apenas neste dispositivo.');if(!fields.length){empty(form,'Nenhum campo.');return;}const submit=el('button','Salvar',form,'ny-primary');submit.type='submit';form.onsubmit=e=>{e.preventDefault();save(key,fields.map(x=>x.value));info.textContent=storageAvailable?'Dados salvos localmente.':'Dados mantidos apenas nesta sessão.';};btn('Limpar formulário',card,()=>{for(const e of fields)e.value='';save(key,[]);info.textContent='Campos limpos.';},'ny-quiet');}
 function quizBlock(b,key,card){let selected=Number.isInteger(saved[key])?saved[key]:-1;const choices=el('div',undefined,card,'ny-choices'),info=status(card);const buttons=b.items.map((x,i)=>btn(x,choices,()=>{selected=i;save(key,i);render();}));function render(){buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===selected)));info.textContent=selected<0?'Escolha uma alternativa.':selected===b.answer?'Resposta correta!':'Resposta incorreta. Tente novamente.';}btn('Tentar novamente',card,()=>{selected=-1;save(key,-1);render();},'ny-quiet');render();}
 function accordionBlock(b,card){for(const x of b.items){const [label,detail]=pair(x);const d=el('details',undefined,card,'ny-disclosure');el('summary',label,d);el('p',detail||'Sem detalhes.',d);}}
 function flashcardsBlock(b,key,card){if(!b.items.length){empty(card);return;}let index=limit(Math.round(numeric(saved[key])),0,b.items.length-1),flipped=false;const front=el('button','',card,'ny-flash');front.type='button';front.onclick=()=>{flipped=!flipped;render();};const info=status(card),r=row(card);btn('Anterior',r,()=>{index=(index+b.items.length-1)%b.items.length;flipped=false;save(key,index);render();});btn('Próximo',r,()=>{index=(index+1)%b.items.length;flipped=false;save(key,index);render();},'ny-primary');function render(){const [a,z]=pair(b.items[index]);front.textContent=flipped?z||a:a;info.textContent=(index+1)+' / '+b.items.length+' · Toque para virar';}render();}
 function budgetBlock(b,key,card){
  const defaults=b.items.map(pair).map(([label,v])=>({label,amount:Number(v)})).filter(x=>x.label&&Number.isFinite(x.amount)&&x.amount>=0&&x.amount<=999999);
  let entries=Array.isArray(saved[key])?saved[key].filter(x=>x&&typeof x.label==='string'&&typeof x.amount==='number'&&Number.isFinite(x.amount)&&x.amount>=0&&x.amount<=999999).slice(0,100):defaults;
  const total=el('div',undefined,card,'ny-number'),list=el('div',undefined,card),form=el('form',undefined,card),name=input(form,'Categoria'),amount=input(form,'Valor','number');amount.min='0';amount.max='999999';amount.step='.01';amount.placeholder='0,00';const submit=el('button','Adicionar valor',form,'ny-primary');submit.type='submit';
  function money(n){return b.unit?b.unit+' '+formatted(n):new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n);}
  function render(){total.textContent=money(entries.reduce((sum,x)=>sum+x.amount,0));list.replaceChildren();for(const [i,x] of entries.entries()){const r=row(list);el('span',x.label,r);el('strong',money(x.amount),r);const remove=btn('×',r,()=>{entries.splice(i,1);save(key,entries);render();},'ny-icon');remove.setAttribute('aria-label','Remover '+x.label);}if(!entries.length)empty(list,'Nenhum lançamento.');}
  form.onsubmit=e=>{e.preventDefault();const value=Number(amount.value);if(!name.value.trim()||!amount.value||!Number.isFinite(value)||value<0||value>999999||entries.length>=100)return;entries.push({label:name.value.trim(),amount:rounded(value)});save(key,entries);name.value='';amount.value='';render();};render();
 }
 function ratingBlock(b,key,card){let n=limit(Math.round(numeric(saved[key],numeric(b.value))),0,5);const r=row(card),info=status(card),stars=Array.from({length:5},(_,i)=>{const e=btn('☆',r,()=>{n=i+1;save(key,n);render();},'ny-star');e.setAttribute('aria-label',(i+1)+' de 5 estrelas');return e;});function render(){stars.forEach((e,i)=>{e.textContent=i<n?'★':'☆';e.setAttribute('aria-pressed',String(i<n));});info.textContent=n+' de 5 estrelas';}render();}
 function tableBlock(b,card){if(!b.items.length){empty(card);return;}const scroll=el('div',undefined,card,'ny-table-scroll'),table=el('table',undefined,scroll),head=el('thead',undefined,table),hr=el('tr',undefined,head),cols=b.items[0].split('|').slice(0,6);for(const cell of cols){const th=el('th',cell.trim(),hr);th.scope='col';}const tbody=el('tbody',undefined,table);for(const x of b.items.slice(1)){const r=el('tr',undefined,tbody),cells=x.split('|');cols.forEach((_,i)=>el('td',(cells[i]||'').trim(),r));}}
 function toggleBlock(b,key,card){const items=b.items.length?b.items:[b.title],values=Array.isArray(saved[key])?saved[key].slice(0,items.length).map(Boolean):items.map(()=>false);for(const [i,label] of items.entries()){const r=el('label',undefined,card,'row ny-toggle');el('span',label,r);const c=input(r,label,'checkbox');c.setAttribute('role','switch');c.checked=!!values[i];c.onchange=()=>{values[i]=c.checked;save(key,values);};}}
 function sliderBlock(b,key,card){const max=Math.max(1,numeric(b.goal,100));const output=el('output','',card,'ny-number'),range=input(card,b.title,'range');range.min='0';range.max=String(max);range.step=String(limit(numeric(b.step,1),.01,max));range.value=String(limit(numeric(saved[key],numeric(b.value)),0,max));function update(){output.textContent=formatted(Number(range.value))+(b.unit?' '+b.unit:'');}range.oninput=()=>{save(key,Number(range.value));update();};update();}
 function calendarBlock(b,key,card){const old=saved[key]&&typeof saved[key]==='object'?saved[key]:{},date=input(card,'Escolher data','date'),note=el('textarea',undefined,card);date.value=typeof old.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(old.date)?old.date:localDay();note.placeholder='Anotação da data';note.maxLength=500;note.setAttribute('aria-label','Anotação da data');const dates=old.notes&&typeof old.notes==='object'&&!Array.isArray(old.notes)?old.notes:{};const info=status(card);function show(){note.value=typeof dates[date.value]==='string'?dates[date.value].slice(0,500):'';info.textContent='Anotações por dia, armazenadas localmente.';}date.onchange=show;btn('Salvar anotação',card,()=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(date.value))return;if(Object.keys(dates).length>=100&&!(date.value in dates)){info.textContent='Limite de 100 datas.';return;}dates[date.value]=note.value;save(key,{date:date.value,notes:dates});info.textContent=storageAvailable?'Anotação salva.':'Anotação mantida apenas nesta sessão.';},'ny-primary');show();}
 function draw(){
  cleanup.forEach(f=>f());cleanup=[];root.replaceChildren();nav.replaceChildren();
  const current=data.spec.pages[page];const heading=el('div',undefined,root,'ny-page-heading');el('h2',current.title,heading);if(current.description)el('p',current.description,heading,'muted');
  const blocks=el('div',undefined,root,'ny-blocks');
  for(const [i,b] of current.blocks.entries()){
   const key=page+':'+i,card=el('section',undefined,blocks);card.dataset.block=b.type;if(['accent','success','warning'].includes(b.tone))card.dataset.tone=b.tone;el('h3',b.title,card);if(b.text)el('p',b.text,card);
   switch(b.type){
    case 'list':listBlock(b,key,card,false);break;
    case 'search':listBlock(b,key,card,true);break;
    case 'checklist':checkBlock(b,key,card,false);break;
    case 'habits':checkBlock(b,key,card,true);break;
    case 'tasks':taskBlock(b,key,card);break;
    case 'notes':notesBlock(b,key,card);break;
    case 'counter':counterBlock(b,key,card,false);break;
    case 'progress':counterBlock(b,key,card,true);break;
    case 'metric':el('div',formatted(numeric(b.value))+(b.unit?' '+b.unit:''),card,'ny-number');break;
    case 'chart':chartBlock(b,key,card);break;
    case 'calculator':calculator(card);break;
    case 'timer':timerBlock(b,key,card);break;
    case 'form':formBlock(b,key,card);break;
    case 'quiz':quizBlock(b,key,card);break;
    case 'accordion':accordionBlock(b,card);break;
    case 'flashcards':flashcardsBlock(b,key,card);break;
    case 'budget':budgetBlock(b,key,card);break;
    case 'rating':ratingBlock(b,key,card);break;
    case 'table':tableBlock(b,card);break;
    case 'toggle':toggleBlock(b,key,card);break;
    case 'slider':sliderBlock(b,key,card);break;
    case 'calendar':calendarBlock(b,key,card);break;
    case 'navigation':{const links=b.items.map(label=>data.spec.pages.findIndex(p=>p.title===label)).filter(i=>i>=0);for(const i of links)btn(data.spec.pages[i].title+' →',card,()=>go(i),'ny-link');if(!links.length)empty(card,'Nenhuma tela vinculada.');break;}
   }
  }
  data.spec.pages.forEach((p,i)=>{const b=btn(undefined,nav,()=>go(i));if(p.icon&&Object.hasOwn(icons,p.icon)){const icon=el('span',icons[p.icon],b,'ny-nav-icon');icon.setAttribute('aria-hidden','true');}el('span',p.title,b);b.setAttribute('aria-current',String(i===page));});
 }
 draw();
}
