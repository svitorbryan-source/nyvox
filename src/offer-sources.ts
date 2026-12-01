import type {Economy} from './economy.ts';
export type Provider='Epic Games'|'Discord Nitro'|'Steam';
export type Offer={provider:Provider;key:string;title:string;url:string;note:string;expires?:number};
const EPIC='https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=pt-BR&country=BR&allowCountries=BR';
const DISCORD='https://support.discord.com/api/v2/help_center/pt-br/sections/22113084771863/articles.json?sort_by=created_at&sort_order=desc&per_page=25';
const STEAM='https://store.steampowered.com/api/featuredcategories?cc=br&l=brazilian';
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Obj:{};
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const str=(v:unknown)=>typeof v==='string'?v:'';
const time=(v:unknown)=>Date.parse(str(v));
const DAY=86400000;
function clean(v:unknown){return str(v).trim().replace(/\s+/g,' ').slice(0,180);}
function unique(offers:Offer[]){return [...new Map(offers.map(o=>[o.key,o])).values()];}
export function parseEpic(data:unknown,now=Date.now()):Offer[]{
 const elements=arr(obj(obj(obj(obj(data).data).Catalog).searchStore).elements);
 const offers:Offer[]=[];
 for(const raw of elements){
  const e=obj(raw),price=obj(obj(e.price).totalPrice),title=clean(e.title);
  if(!title||typeof price.originalPrice!=='number'||price.originalPrice<=0||price.discountPrice!==0)continue;
  const slug=[...arr(e.catalogNs&&obj(e.catalogNs).mappings),...arr(e.offerMappings)].map(x=>str(obj(x).pageSlug)).find(x=>/^[a-z0-9][a-z0-9-]{0,180}$/i.test(x))??str(e.productSlug).replace(/\/home$/,'');
  if(!/^[a-z0-9][a-z0-9-]{0,180}$/i.test(slug))continue;
  for(const group of arr(obj(e.promotions).promotionalOffers)){
   for(const rawOffer of arr(obj(group).promotionalOffers)){
    const o=obj(rawOffer),start=time(o.startDate),end=time(o.endDate);
    if(!Number.isFinite(start)||!Number.isFinite(end)||start>now||end<=now||obj(o.discountSetting).discountPercentage!==0)continue;
    const id=str(e.id)||slug;
    offers.push({provider:'Epic Games',key:'epic:'+id+':'+start,title,url:'https://store.epicgames.com/pt-BR/p/'+slug,note:'Oferta de 100% de desconto na loja brasileira. Confira os requisitos antes de resgatar.',expires:end});
   }
  }
 }
 return unique(offers).slice(0,20);
}
export function parseNitro(data:unknown,now=Date.now()):Offer[]{
 const offers:Offer[]=[];
 for(const raw of arr(obj(data).articles)){
  const a=obj(raw),title=clean(a.title),created=time(a.created_at),id=String(a.id??'');
  if(a.draft!==false||!/^\d{8,20}$/.test(id)||!Number.isFinite(created)||created>now||now-created>7*DAY)continue;
  if(!/\bnitro\b/i.test(title)||!/(promo|oferta|offer|trial|teste|m[eê]s|meses|months?|weeks?|semanas?|benef[ií]cio|rewards)/i.test(title)||/eligibilidade|eligibility guide/i.test(title))continue;
  let url:URL;try{url=new URL(str(a.html_url));}catch{continue;}
  if(url.protocol!=='https:'||url.hostname!=='support.discord.com'||url.username||url.password||url.port||!new RegExp('^/hc/(?:pt-br|en-us)/articles/'+id+'(?:-|/|$)','i').test(url.pathname))continue;
  url.search='';url.hash='';
  offers.push({provider:'Discord Nitro',key:'nitro:'+id,title,url:url.href,note:'Novo anúncio no suporte oficial. Não garante Nitro gratuito nem disponibilidade para todos: leia os prazos, condições, região e elegibilidade.'});
 }
 return unique(offers).slice(0,10);
}
export function parseSteam(data:unknown):Offer[]{
 const offers:Offer[]=[];
 for(const raw of arr(obj(obj(data).specials).items)){
  const a=obj(raw),id=String(a.id??''),title=clean(a.name);
  if(!/^\d{1,12}$/.test(id)||!title||a.discount_percent!==100||a.final_price!==0||typeof a.original_price!=='number'||a.original_price<=0||a.type!==0)continue;
  offers.push({provider:'Steam',key:'steam:'+id,title,url:'https://store.steampowered.com/app/'+id+'/',note:'A loja informa 100% de desconto. Confira se é licença permanente ou acesso temporário, além da disponibilidade regional.'});
 }
 return unique(offers).slice(0,20);
}
async function json(url:string){
 const r=await fetch(url,{signal:AbortSignal.timeout(12000),redirect:'error',headers:{Accept:'application/json'}});
 if(!r.ok||!r.body||!r.headers.get('content-type')?.includes('json'))throw Error('Fonte indisponível: '+r.status);
 const reader=r.body.getReader();const chunks:Uint8Array[]=[];let bytes=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>4_000_000)throw Error('Resposta acima do limite');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
 return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}
export const providers=[
 {name:'Epic Games',load:async()=>{const data=await json(EPIC);if(!Array.isArray(obj(obj(obj(obj(data).data).Catalog).searchStore).elements))throw Error('Estrutura Epic inesperada');return parseEpic(data);}},
 {name:'Discord Nitro',load:async()=>{const data=await json(DISCORD);if(!Array.isArray(obj(data).articles))throw Error('Estrutura Nitro inesperada');return parseNitro(data);}},
 {name:'Steam',load:async()=>{const data=await json(STEAM);if(!Array.isArray(obj(obj(data).specials).items))throw Error('Estrutura Steam inesperada');return parseSteam(data);}},
] as const;
export async function pollOffers(db:Economy,send:(g:string,c:string,n:Offer)=>Promise<void>){
 const targets=db.alertTargets();if(!targets.length)return;
 for(const source of providers){
  let offers:Offer[];
  try{offers=await source.load();}catch(e){console.warn('Fonte de ofertas indisponível:',source.name,e instanceof Error?e.name:'Erro');continue;}
  for(const t of targets){
   for(const n of offers.filter(n=>!db.alertSeen(t.guild,n.key)).slice(0,3).reverse()){
    if(n.expires!==undefined&&n.expires<=Date.now())continue;
    if(db.alertChannel(t.guild)!==t.channel)break;
    try{await send(t.guild,t.channel,n);db.markAlert(t.guild,n.key);}catch{console.warn('Não foi possível publicar oferta:',source.name);break;}
   }
  }
 }
}
