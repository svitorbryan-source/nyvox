import {RuleError} from './economy.ts';
export class GenerationGate{
 private active=new Set<string>();private recent=new Map<string,number>();private attempts:number[]=[];private blockedUntil=0;
 enter(actor:string,now=Date.now()){
  for(const [u,t] of this.recent)if(t<=now)this.recent.delete(u);
  this.attempts=this.attempts.filter(t=>t>now-3600000);
  if(this.active.has(actor))throw new RuleError('Seu projeto ainda está sendo gerado.');
  if(this.blockedUntil>now)throw new RuleError('A Groq atingiu o limite. Tente novamente em '+Math.ceil((this.blockedUntil-now)/1000)+' segundos.');
  if(this.active.size>=3)throw new RuleError('Há três gerações em andamento. Tente novamente em alguns segundos.');
  const wait=this.recent.get(actor)??0;
  if(wait>now)throw new RuleError('Aguarde '+Math.ceil((wait-now)/1000)+' segundos antes de gerar novamente.');
  if(this.attempts.length>=60)throw new RuleError('Limite compartilhado de geração. Tente novamente em '+Math.ceil((this.attempts[0]+3600000-now)/1000)+' segundos.');
  this.active.add(actor);this.attempts.push(now);
 }
 finish(actor:string,ok:boolean,now=Date.now()){this.active.delete(actor);this.recent.set(actor,now+(ok?10000:3000));}
 providerLimit(retryAfter:string|null,now=Date.now()){
  const seconds=retryAfter&&/^\d+(?:\.\d+)?$/.test(retryAfter)?Number(retryAfter):NaN;
  const date=retryAfter?Date.parse(retryAfter):NaN;
  const delay=Number.isFinite(seconds)?seconds*1000:Number.isFinite(date)?date-now:30000;
  this.blockedUntil=Math.max(this.blockedUntil,now+Math.max(1000,delay));
  return Math.ceil((this.blockedUntil-now)/1000);
 }
}
const gate=new GenerationGate();
export const DEFAULT_PROJECT_MODEL='openai/gpt-oss-120b';
export function aiAvailable(){return Boolean(process.env.GROQ_API_KEY?.trim());}
export async function projectJSON(actor:string,system:string,idea:string):Promise<unknown>{
 const key=process.env.GROQ_API_KEY?.trim();
 if(!key)throw new RuleError('Geração indisponível. A equipe precisa configurar a IA.');
 const input=idea.trim();
 if(!input||input.length>1000)throw new RuleError('Descreva o projeto em até 1000 caracteres.');
 if(/\b(?:[\w-]{24,}\.[\w-]{6,}\.[\w-]{20,}|sk-[\w-]{20,}|gsk_[\w-]{20,})\b/i.test(input))throw new RuleError('Não inclua tokens ou chaves de acesso.');
 gate.enter(actor);let ok=false;
 try{
  const response=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},signal:AbortSignal.timeout(25000),body:JSON.stringify({model:process.env.GROQ_PROJECT_MODEL?.trim()||DEFAULT_PROJECT_MODEL,messages:[{role:'system',content:system},{role:'user',content:input}],response_format:{type:'json_object'},temperature:0.2,max_completion_tokens:4000})});
  if(!response.ok){console.warn('Project AI HTTP',response.status);if(response.status===429){const wait=gate.providerLimit(response.headers.get('retry-after'));throw new RuleError('A Groq atingiu o limite. Tente novamente em '+wait+' segundos.');}throw new RuleError(response.status===401||response.status===403?'IA indisponível. A equipe precisa verificar a configuração da API.':'Geração temporariamente indisponível.');}
  const data=await response.json() as {choices?:{message?:{content?:string}}[]};
  const content=data.choices?.[0]?.message?.content;
  if(!content||content.length>18000)throw new RuleError('Resposta inválida. Tente outra descrição.');
  try{const result=JSON.parse(content);ok=true;return result;}catch{throw new RuleError('Resposta inválida. Tente outra descrição.');}
 }catch(e){if(e instanceof RuleError)throw e;throw new RuleError('Não foi possível gerar o projeto. Tente novamente.');}
 finally{gate.finish(actor,ok);}
}
