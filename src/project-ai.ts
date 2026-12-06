import {RuleError} from './economy.ts';
const active=new Set<string>(),recent=new Map<string,number>();let windowStart=0,requests=0;
export const DEFAULT_PROJECT_MODEL='openai/gpt-oss-120b';
export function aiAvailable(){return Boolean(process.env.GROQ_API_KEY?.trim());}
export async function projectJSON(actor:string,system:string,idea:string):Promise<unknown>{
 const key=process.env.GROQ_API_KEY?.trim();
 if(!key)throw new RuleError('Geração indisponível. A equipe precisa configurar a IA.');
 const input=idea.trim();
 if(!input||input.length>1000)throw new RuleError('Descreva o projeto em até 1000 caracteres.');
 if(/\b(?:[\w-]{24,}\.[\w-]{6,}\.[\w-]{20,}|sk-[\w-]{20,}|gsk_[\w-]{20,})\b/i.test(input))throw new RuleError('Não inclua tokens ou chaves de acesso.');
 const now=Date.now();for(const [u,t] of recent)if(t<=now)recent.delete(u);
 if(now-windowStart>=3600000){windowStart=now;requests=0;}
 if(active.has(actor)||active.size>=3||recent.has(actor)||requests>=30)throw new RuleError('Limite de geração atingido. Tente novamente mais tarde.');
 active.add(actor);recent.set(actor,now+60000);requests++;
 try{
  const response=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},signal:AbortSignal.timeout(25000),body:JSON.stringify({model:process.env.GROQ_PROJECT_MODEL?.trim()||DEFAULT_PROJECT_MODEL,messages:[{role:'system',content:system},{role:'user',content:input}],response_format:{type:'json_object'},temperature:0.2,max_completion_tokens:4000})});
  if(!response.ok){console.warn('Project AI HTTP',response.status);throw new RuleError(response.status===429?'Limite da IA atingido. Tente mais tarde.':response.status===401||response.status===403?'IA indisponível. A equipe precisa verificar a configuração da API.':'Geração temporariamente indisponível.');}
  const data=await response.json() as {choices?:{message?:{content?:string}}[]};
  const content=data.choices?.[0]?.message?.content;
  if(!content||content.length>18000)throw new RuleError('Resposta inválida. Tente outra descrição.');
  try{return JSON.parse(content);}catch{throw new RuleError('Resposta inválida. Tente outra descrição.');}
 }catch(e){if(e instanceof RuleError)throw e;throw new RuleError('Não foi possível gerar o projeto. Tente novamente.');}
 finally{active.delete(actor);}
}
