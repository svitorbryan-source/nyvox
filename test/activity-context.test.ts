import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const code=readFileSync(new URL('../activity/context.js',import.meta.url),'utf8');
const {checkActivityContext,safeActivityError,withTimeout,oauthReason,authorizeActivity}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
test('Activity context requires real Discord launch query parameters',()=>{
 const id='1577423127619829912';
 assert.equal(checkActivityContext('',id),'FRAME_ID_AUSENTE');
 assert.equal(checkActivityContext('?frame_id=a',id),'INSTANCE_ID_AUSENTE');
 assert.equal(checkActivityContext('?frame_id=a&instance_id=b&platform=mobile',id),'');
 assert.equal(checkActivityContext('?frame_id=a&instance_id=b&platform=unknown',id),'PLATAFORMA_INVALIDA');
 assert.equal(checkActivityContext('',undefined),'CLIENT_ID_INVALIDO');
});
test('SDK diagnostics preserve only allowed codes and handle timeouts',async()=>{
 assert.equal(safeActivityError(Error('SDK_TIMEOUT')),'SDK_TIMEOUT');
 assert.equal(safeActivityError(Error('private token')),'');
 assert.equal(await withTimeout(Promise.resolve('ready'),100,'SDK_TIMEOUT'),'ready');
 await assert.rejects(withTimeout(new Promise(()=>{}),5,'SDK_TIMEOUT'),/SDK_TIMEOUT/);
});

test('OAuth diagnosis reads RPC data without exposing arbitrary messages',()=>{
 assert.equal(oauthReason({code:5000,message:'OAuth2 Error: invalid_request: Missing "redirect_uri" in request.'}),'REDIRECT_URI');
 assert.equal(oauthReason({code:5000,message:'OAuth2 Error: access_denied: user cancelled'}),'ACCESS_DENIED');
 assert.equal(oauthReason({code:5000,message:'secret-test-token'}),'OAUTH_UNKNOWN');
});
test('SDK retries with optional prompt omitted only when interaction is required',async()=>{
 const calls:Record<string,unknown>[]=[];
 const sdk={commands:{authorize:async(args:Record<string,unknown>)=>{calls.push(args);if(calls.length===1)throw {code:5000,message:'consent_required'};return {code:'mock'};}}};
 assert.deepEqual(await authorizeActivity(sdk,'1577423127619829912'),{code:'mock'});
 assert.equal(calls.length,2);assert.equal(calls[0].prompt,'none');assert(!('prompt' in calls[1]));assert.deepEqual(calls[1].scope,['identify']);
 let n=0;const denied={commands:{authorize:async()=>{n++;throw {code:5000,message:'access_denied'};}}};
 await assert.rejects(authorizeActivity(denied,'1577423127619829912'));assert.equal(n,1);
});
