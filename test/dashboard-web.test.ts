import {test} from 'node:test';import assert from 'node:assert/strict';
// @ts-expect-error standalone browser module is intentionally plain JS
import {parseSnapshot} from '../site/dashboard.js';
test('painel web rejeita links expirados e dados inválidos',()=>{
 const p={v:1,t:100,w:5,b:2,x:30,n:0,r:null,d:null,p:'teste'};
 const encode=(x:unknown)=>'#v1='+Buffer.from(JSON.stringify(x)).toString('base64url');
 assert.equal(parseSnapshot(encode(p),100000)?.w,5);
 assert.equal(parseSnapshot(encode(p),700000),null);
 assert.equal(parseSnapshot(encode({...p,w:-1}),100000),null);
 assert.equal(parseSnapshot(encode({...p,p:'https://evil.example'}),100000),null);
 assert.equal(parseSnapshot(encode({...p,d:'__proto__'}),100000),null);
});
