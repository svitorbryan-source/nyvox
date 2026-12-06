import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ActivitySelections,buildActivityBundle,exchangeIdentity} from '../src/app-activity.ts';
import {AppStore} from '../src/app-store.ts';
import {parseAppSpec} from '../src/app-render.ts';
test('Activity only returns a current draft to its matching authenticated user and instance',()=>{
 const store=new AppStore(':memory:');try{
 const spec=parseAppSpec({theme:'dark',accent:'#abcdef',summary:'App',pages:[{title:'Início',blocks:[{type:'counter',title:'Total'}]}]});
 const d=store.create('g','u','App','https://example.com/icon.png',spec);const s=new ActivitySelections();
 s.bind('instance','g','u',d,1000);assert.equal(s.get('instance','u',store,1001)?.name,'App');assert.equal(s.get('instance','u',store,1001)?.icon,'');assert(!s.get('instance','other',store,1001));assert(!s.get('other','u',store,1001));assert(!s.get('instance','u',store,901001));
 s.bind('instance','g','u',d,2000);store.revise('g','u',d.id,d.revision,'New','',spec);assert(!s.get('instance','u',store,2001));
 }finally{store.close();}
});
test('official SDK browser bundle compiles',async()=>{const bundle=await buildActivityBundle();assert(bundle.length>1000);assert(bundle.includes('/api/activity'));});
test('OAuth exchanges the code on the server and verifies identity',async t=>{
 const calls:string[]=[];
 t.mock.method(globalThis,'fetch',async(input:Parameters<typeof fetch>[0],init?:RequestInit)=>{
  calls.push(String(input));if(calls.length===1){assert.equal((init?.body as URLSearchParams).get('client_secret'),'mock-secret');return Response.json({access_token:'mock-access',scope:'identify'});}
  assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer mock-access');return Response.json({id:'123456789012345678'});
 });
 assert.deepEqual(await exchangeIdentity('code','123456789012345678','mock-secret'),{user:'123456789012345678',access_token:'mock-access'});assert.equal(calls.length,2);
});
