import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pingText} from '../src/ping.ts';
test('ping displays measured gateway latency, not a fabricated or unavailable number',()=>{
 assert.equal(pingText(85.4),'🏓 Pong! **85ms**');
 assert.equal(pingText(1022),'🏓 Pong! **1022ms**');
 assert.equal(pingText(0),'🏓 Pong! **0ms**');
 for(const n of [-1,NaN,Infinity])assert.match(pingText(n),/indisponível/);
});
