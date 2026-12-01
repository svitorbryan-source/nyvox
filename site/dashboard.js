const badges={estrela:'⭐ Estrela',raio:'⚡ Raio',diamante:'💎 Diamante',lua:'🌙 Lua',galaxia:'🌌 Galáxia',coroa:'👑 Coroa',cometa:'☄️ Cometa',eclipse:'🌑 Eclipse',nyvox:'💜 Nyvox'};
export function parseSnapshot(hash,now=Date.now()){
 if(typeof hash!=='string'||!/^#v1=[a-zA-Z0-9_-]{1,450}$/.test(hash))return null;
 try{
  const raw=hash.slice(4).replace(/-/g,'+').replace(/_/g,'/');
  const p=JSON.parse(atob(raw));
  if(!p||p.v!==1||!Number.isSafeInteger(p.t)||p.t>Math.floor(now/1000)+30||Math.floor(now/1000)-p.t>=600)return null;
  for(const k of ['w','b','x','n'])if(!Number.isSafeInteger(p[k])||p[k]<0||p[k]>1000000000000)return null;
  if(p.r!==null&&(!Number.isSafeInteger(p.r)||p.r<1))return null;
  if(p.d!==null&&!Object.hasOwn(badges,p.d))return null;
  if(p.p!==null&&(typeof p.p!=='string'||!(/^[a-z0-9][a-z0-9._-]{2,23}$/).test(p.p)))return null;
  return p;
 }catch{return null;}
}
if(typeof document!=='undefined'){
 const $=id=>document.getElementById(id);
 const raw=location.hash;
 const data=parseSnapshot(raw);
 if(raw)history.replaceState(null,'',location.pathname+location.search);
 const fmt=new Intl.NumberFormat('pt-BR');
 function clear(){for(const id of ['level','xp','wallet','bank','rank','badge','inventory','biox','stamp'])$(id).textContent='';$('profile').removeAttribute('href');$('profile').hidden=true;$('progress').value=0;$('data').hidden=true;$('notice').hidden=false;}
 if(data){
  $('notice').hidden=true;$('data').hidden=false;
  $('level').textContent=fmt.format(Math.floor(data.x/100)+1);$('progress').value=data.x%100;
  $('xp').textContent=fmt.format(data.x)+' XP';$('wallet').textContent=fmt.format(data.w);$('bank').textContent=fmt.format(data.b);
  $('rank').textContent=data.r===null?'Sem posição':'#'+fmt.format(data.r);$('badge').textContent=badges[data.d]??'Nenhum';
  $('inventory').textContent=fmt.format(data.n)+' itens';$('biox').textContent=data.p?'@'+data.p:'Não vinculada';
  if(data.p){$('profile').href='https://biox-bio.vercel.app/'+data.p;$('profile').hidden=false;}
  $('stamp').textContent='Gerado '+new Date(data.t*1000).toLocaleString('pt-BR');
  setTimeout(clear,Math.max(0,(data.t+600)*1000-Date.now()));
  $('clear').addEventListener('click',clear);
 }else if(raw){$('notice').querySelector('h2').textContent='Link inválido ou expirado';}
}
