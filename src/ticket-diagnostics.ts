import {publicLink} from './ticket-context.ts';
export function linkWarnings(text:string){
 const urls=text.match(/(?:https?:\/\/|www\.)[^\s<>"\])]+/gi)??[];
 const warnings:string[]=[];
 for(const raw of urls.slice(0,5)){
  let u:URL;try{u=new URL(raw.startsWith('www.')?'https://'+raw:raw);}catch{continue;}
  const host=u.hostname.toLowerCase();
  if(u.protocol==='http:')warnings.push('Um endereço usa HTTP sem criptografia.');
  if(u.username||u.password||!publicLink(raw)||host.includes('xn--')||/(?:discord|steam|nitro|roblox|paypal|nubank).*(?:gift|bonus|free|login|verify|resgate)/i.test(host))warnings.push('Um endereço tem sinais que merecem verificação (domínio, credenciais, convite ou formato).');
 }
 return [...new Set(warnings)].join(' '); // heuristic only, not an external reputation verdict
}
export async function publicServiceStatus(service:'biox'|'discord',signal?:AbortSignal,fetcher:typeof fetch=fetch){
 const url=service==='biox'?'https://biox-bio.vercel.app/':'https://discordstatus.com/api/v2/status.json';
 try{
  const r=await fetcher(url,{method:'GET',redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(7000)]):AbortSignal.timeout(7000)});
  const http=r.status;
  if(service==='discord'&&r.ok){
   const body=await r.text();if(body.length>20000)return 'Discord: resposta de status inesperada.';
   const d=JSON.parse(body),indicator=d?.status?.indicator;
   if(['none','minor','major','critical','maintenance'].includes(indicator))return 'Discord Status oficial: '+({none:'sem incidente geral indicado',minor:'incidente menor',major:'incidente importante',critical:'incidente crítico',maintenance:'manutenção'} as Record<string,string>)[indicator]+'.';
  }
  await r.body?.cancel().catch(()=>{});
  return (service==='biox'?'BioX':'Discord')+': endpoint público respondeu HTTP '+http+'. Isso não comprova funcionamento de todos os recursos.';
 }catch{return (service==='biox'?'BioX':'Discord')+': não foi possível consultar o endpoint público. Não confirma queda do serviço.';}
}
export function serviceRequested(q:string):'biox'|'discord'|null{
 if(!/\b(?:status|fora do ar|caiu|inst[aá]vel|offline|funcionando|indispon[ií]vel|est[aá] online)\b/i.test(q))return null;
 return /\bbiox\b/i.test(q)?'biox':/\bdiscord\b/i.test(q)?'discord':null;
}
