import {test} from 'node:test';
import assert from 'node:assert/strict';
import {formatLoginFailure} from '../src/login-diagnostics.ts';

test('login diagnostics include error name and code without exposing the token',()=>{
 const token='abcdefghijklmnopqrstuvwx.yyyyyy.zzzzzzzzzzzzzzzzzzzzzzzz';
 const result=formatLoginFailure(Object.assign(new Error('Invalid token '+token),{code:50035}),token);
 assert.match(result,/name=Error/);
 assert.match(result,/code=50035/);
 assert.ok(!result.includes(token));
 assert.match(result,/\\[REDACTED\\]/);
});

test('login diagnostics redact token-shaped values and bound message length',()=>{
 const secret='abcdefghijklmnopqrstuvwx.yyyyyy.zzzzzzzzzzzzzzzzzzzzzzzz';
 const result=formatLoginFailure(new Error('failure '+secret+' '+ 'x'.repeat(400)), 'different-token');
 assert.ok(!result.includes(secret));
 assert.ok(result.length<350);
});
