import {test} from 'node:test';
import assert from 'node:assert/strict';
import {preserveActivityEntry,commandErrorCode} from '../src/command-sync.ts';
import {ActivityStartupError,activityStartupDiagnostic} from '../src/app-activity.ts';
test('global synchronization preserves the Activity entry point without response-only fields',()=>{
 const body=[{name:'ping',description:'Ping',type:1 as const}];
 const existing=[{id:'entry-id',application_id:'app',type:4,name:'launch',description:'Launch',handler:2,contexts:[0,1,2],integration_types:[0,1],version:'version'}];
 assert.deepEqual(preserveActivityEntry(body,existing),[...body,{type:4,name:'launch',description:'Launch',handler:2,contexts:[0,1,2],integration_types:[0,1]}]);
 assert.deepEqual(preserveActivityEntry(body,[]),body);
 assert.throws(()=>preserveActivityEntry(body,{}));
});
test('startup errors redact untrusted exception details and credentials',()=>{
 assert.match(activityStartupDiagnostic(new ActivityStartupError('CLIENT_SECRET_AUSENTE','Configuração ausente')),/CLIENT_SECRET_AUSENTE/);
 assert.match(activityStartupDiagnostic({code:'EADDRINUSE',message:'secret'}),/EADDRINUSE/);
 assert(!activityStartupDiagnostic(new Error('secret-token')).includes('secret-token'));
 assert.equal(commandErrorCode({code:50240,status:400,message:'secret'}),'código 50240 / HTTP 400');
});
