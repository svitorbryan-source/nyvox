import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {exchangeIdentity} from '../src/app-activity.ts';
const require=createRequire(import.meta.url);
const relay=require('../activity-auth/api/exchange.js') as (req:unknown,res:unknown)=>Promise<unknown>;
const id='1577423127619829912';
function req(body:unknown,method='POST'){return {method,headers:{'content-type':'application/json'},body};}
async function invoke(body:unknown,method='POST'){
 let status=0;let data:unknown;
 const res={setHeader(){},status(s:number){status=s;return this;},json(d:unknown){data=d;return this;}};
 await relay(req(body,method),res);return {status,data};
}
test('remote OAuth relay refuses unconfigured service and foreign client, exchanges only identify',async()=>{
 const before=process.env.NYVOX_ACTIVITY_CLIENT_SECRET;
 const original=globalThis.fetch;
 try{
  delete process.env.NYVOX_ACTIVITY_CLIENT_SECRET;
  assert.equal((await invoke({client_id:id,code:'mock'})).status,503);
  process.env.NYVOX_ACTIVITY_CLIENT_SECRET='test-only';
  assert.equal((await invoke({client_id:'123456789012345678',code:'mock'})).status,400);
  globalThis.fetch=async(input,opts)=>{
   assert.equal(String(input),'https://discord.com/api/v10/oauth2/token');
   assert.equal((opts?.body as URLSearchParams).get('client_secret'),'test-only');
   return Response.json({access_token:'temporary-test-token',scope:'identify',refresh_token:'never-return'});
  };
  assert.deepEqual(await invoke({client_id:id,code:'mock'}),{status:200,data:{access_token:'temporary-test-token',scope:'identify'}});
 }finally{globalThis.fetch=original;if(before===undefined)delete process.env.NYVOX_ACTIVITY_CLIENT_SECRET;else process.env.NYVOX_ACTIVITY_CLIENT_SECRET=before;}
});
test('bot exchanges via fixed HTTPS service and independently verifies Discord identity',async()=>{
 const original=globalThis.fetch;let count=0;
 try{
  globalThis.fetch=async(input,opts)=>{
   count++;
   if(count===1){assert.equal(String(input),'https://nyvox-activity-auth.vercel.app/api/exchange');assert.deepEqual(JSON.parse(String(opts?.body)),{client_id:id,code:'mock'});return Response.json({access_token:'temp',scope:'identify'});}
   assert.equal(String(input),'https://discord.com/api/v10/users/@me');assert.equal((opts?.headers as Record<string,string>).Authorization,'Bearer temp');return Response.json({id:'123456789012345678'});
  };
  assert.deepEqual(await exchangeIdentity('mock',id),{user:'123456789012345678',access_token:'temp'});
  assert.equal(count,2);
  await assert.rejects(exchangeIdentity('mock','123456789012345678'),/serviço de autenticação/);
 }finally{globalThis.fetch=original;}
});
