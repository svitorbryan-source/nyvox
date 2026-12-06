import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const code=readFileSync(new URL('../activity/context.js',import.meta.url),'utf8');
const {checkActivityContext,safeActivityError,withTimeout}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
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
