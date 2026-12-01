import type {Economy} from './economy.ts';
type Notice={title:string;url:string};
const FEED='https://news.xbox.com/en-us/tag/free-play-days/feed/';
function decode(s:string){return s.replace(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/,'$1').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/<[^>]*>/g,'').trim();}
export function parseXboxFeed(xml:string):Notice[]{
 const notices:Notice[]=[];
 for(const [,item] of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)){
  const title=decode(/<title(?:\s[^>]*)?>([\s\S]*?)<\/title>/i.exec(item)?.[1]??'');
  const link=decode(/<link(?:\s[^>]*)?>([\s\S]*?)<\/link>/i.exec(item)?.[1]??'');
  if(!/^Free Play Days\b/i.test(title))continue;
  try{const u=new URL(link);if(u.protocol!=='https:'||u.hostname!=='news.xbox.com'||u.username||u.password||u.port)continue;u.hash='';u.search='';notices.push({title:title.slice(0,200),url:u.href});}catch{}
  if(notices.length>=10)break;
 }
 return [...new Map(notices.map(n=>[n.url,n])).values()];
}
export async function loadXbox(){
 const r=await fetch(FEED,{signal:AbortSignal.timeout(12000),redirect:'error',headers:{Accept:'application/rss+xml,application/xml,text/xml'}});
 if(!r.ok||!r.body)throw Error('Feed indisponível');
 const reader=r.body.getReader();let size=0;const chunks:Uint8Array[]=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1000000)throw Error('Feed muito grande');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
 const xml=Buffer.concat(chunks).toString('utf8');
 if(!/<rss(?:\s|>)/i.test(xml)||!/<channel(?:\s|>)/i.test(xml))throw Error('Estrutura RSS inesperada');
 return parseXboxFeed(xml);
}
export async function pollXbox(db:Economy,send:(guild:string,channel:string,notice:Notice)=>Promise<void>){
 const targets=db.alertTargets();if(!targets.length)return;
 const offers=await loadXbox();if(!offers.length)return;
 for(const t of targets){
  if(!db.alertInitialized(t.guild)){db.initAlerts(t.guild,offers.map(x=>x.url));continue;}
  for(const n of offers.filter(n=>!db.alertSeen(t.guild,n.url)).slice(0,3).reverse()){
   try{await send(t.guild,t.channel,n);db.markAlert(t.guild,n.url);}catch{break;}
  }
 }
}
