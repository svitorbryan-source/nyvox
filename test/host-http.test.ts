import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHostHttp,hostPort} from '../src/host-http.ts';
import {startActivityServer,closeActivityServer} from '../src/app-activity.ts';
import {AppStore} from '../src/app-store.ts';

test('hosting port has priority, with activity fallback and validation',()=>{
 assert.equal(hostPort({PORT:'8080',NYVOX_ACTIVITY_PORT:'3000'}),8080);
 assert.equal(hostPort({NYVOX_ACTIVITY_PORT:'4000'}),4000);
 assert.equal(hostPort({}),3000);
 for(const PORT of ['0','65536','oops'])assert.throws(()=>hostPort({PORT}));
});
test('health is independent of Activity and reflects Discord readiness',async()=>{
 let ready=false;
 const host=createHostHttp(()=>ready);
 host.server.listen(0,'127.0.0.1');await once(host.server,'listening');
 const address=host.server.address();assert(address&&typeof address!=='string');
 const url='http://127.0.0.1:'+address.port;
 try{
  const health=await fetch(url+'/health');assert.equal(health.status,200);assert.deepEqual(await health.json(),{ok:true,process:'alive',gatewayReady:false});
  assert.equal((await fetch(url+'/ready')).status,503);
  assert.equal((await fetch(url+'/health',{method:'HEAD'})).status,200);
  assert.equal((await fetch(url+'/ready',{method:'HEAD'})).status,503);
  ready=true;
  const response=await fetch(url+'/health');assert.equal(response.status,200);assert.deepEqual(await response.json(),{ok:true,process:'alive',gatewayReady:true});
  assert.equal((await fetch(url+'/ready')).status,200);
  assert.deepEqual(await (await fetch(url+'/ready')).json(),{ok:true,gatewayReady:true});
  assert.equal((await fetch(url+'/')).status,404);
  host.setActivity((_req,res)=>{res.end('activity');});
  assert.equal(await (await fetch(url+'/')).text(),'activity');
  assert.deepEqual(await (await fetch(url+'/health')).json(),{ok:true,process:'alive',gatewayReady:true});
  host.setActivity();
  assert.equal((await fetch(url+'/')).status,404);
  assert.equal((await fetch(url+'/health')).status,200);
  ready=false;assert.equal((await fetch(url+'/health')).status,200);assert.equal((await fetch(url+'/ready')).status,503);
 }finally{await new Promise<void>((resolve,reject)=>host.server.close(e=>e?reject(e):resolve()));}
});
test('disabled or misconfigured Activity does not remove health handling',async()=>{
 const oldEnabled=process.env.NYVOX_ACTIVITY_ENABLED,oldSecret=process.env.NYVOX_ACTIVITY_CLIENT_SECRET;
 const host=createHostHttp(()=>true),store=new AppStore(':memory:');
 host.server.listen(0,'127.0.0.1');await once(host.server,'listening');
 const address=host.server.address();assert(address&&typeof address!=='string');
 const url='http://127.0.0.1:'+address.port;
 try{
  process.env.NYVOX_ACTIVITY_ENABLED='false';
  await startActivityServer(store,'123456789012345678',host);
  assert.equal((await fetch(url+'/health')).status,200);
  process.env.NYVOX_ACTIVITY_ENABLED='true';delete process.env.NYVOX_ACTIVITY_CLIENT_SECRET;
  await assert.rejects(startActivityServer(store,'123456789012345678',host),/segredo/);
  assert.equal((await fetch(url+'/health')).status,200);
 }finally{
  if(oldEnabled===undefined)delete process.env.NYVOX_ACTIVITY_ENABLED;else process.env.NYVOX_ACTIVITY_ENABLED=oldEnabled;
  if(oldSecret===undefined)delete process.env.NYVOX_ACTIVITY_CLIENT_SECRET;else process.env.NYVOX_ACTIVITY_CLIENT_SECRET=oldSecret;
  closeActivityServer();store.close();
  await new Promise<void>((resolve,reject)=>host.server.close(e=>e?reject(e):resolve()));
 }
});
