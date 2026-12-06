import {test} from 'node:test';
import assert from 'node:assert/strict';
import {projectJSON,DEFAULT_PROJECT_MODEL,aiAvailable} from '../src/project-ai.ts';
import {parseMicroProject} from '../src/microbit.ts';
test('configuração ausente não chama API; geração simulada usa modelo e JSON corretos',async t=>{
 const old=process.env.GROQ_API_KEY,model=process.env.GROQ_PROJECT_MODEL;
 try{
  delete process.env.GROQ_API_KEY;delete process.env.GROQ_PROJECT_MODEL;
  assert.equal(aiAvailable(),false);await assert.rejects(()=>projectJSON('no-key','JSON','LED'));
  process.env.GROQ_API_KEY='mock-not-a-real-key';assert(aiAvailable());
  const mocked=t.mock.method(globalThis,'fetch',async(input:Parameters<typeof fetch>[0],init?:RequestInit)=>{
   assert.equal(String(input),'https://api.groq.com/openai/v1/chat/completions');
   const body=JSON.parse(String(init?.body));assert.equal(body.model,DEFAULT_PROJECT_MODEL);assert.equal(body.response_format.type,'json_object');
   assert.equal(body.messages[1].content,'Coração piscando');
   return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({title:'Coração',code:'basic.showIcon(IconNames.Heart)',explanation:'Mostra um coração.'})}}]}),{status:200});
  });
  const p=parseMicroProject(await projectJSON('demo','JSON','Coração piscando'));assert.equal(p.title,'Coração');assert.equal(mocked.mock.callCount(),1);
  await assert.rejects(()=>projectJSON('demo','JSON','Outro projeto'));assert.equal(mocked.mock.callCount(),1);
 }finally{if(old===undefined)delete process.env.GROQ_API_KEY;else process.env.GROQ_API_KEY=old;if(model===undefined)delete process.env.GROQ_PROJECT_MODEL;else process.env.GROQ_PROJECT_MODEL=model;}
});
