import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ChannelModStore,extraParse,boundedInt} from '../src/moderation-extra.ts';
import {parseModeration} from '../src/moderation.ts';
import {isKnownPrefixCommand} from '../src/command-cleanup.ts';
test('comandos reconhecidos, limites e aliases de timeout',()=>{for(const k of ['unban','clear','slowmode','lock','unlock','hide','unhide','nick','removercargo','avatar','userinfo','warnings','warns','renamecanal','topic','announce']){assert.equal(extraParse('.'+k)?.action,k);assert(isKnownPrefixCommand('.'+k));}assert.equal(boundedInt('50',1,50),50);for(const n of ['-1','51','a','1.5'])assert.throws(()=>boundedInt(n,1,50));assert.equal(parseModeration('.timeout 123456789012345678 10m')?.action,'mute');assert.equal(parseModeration('.untimeout 123456789012345678')?.action,'unmute');});
test('restauração de permissões é isolada e não inventa estado',()=>{const d=new ChannelModStore(':memory:');try{d.save('g','c','send',0);d.save('g','c','view',1);assert.equal(d.get('g','c','send')?.state,0);assert.equal(d.get('other','c','send'),undefined);assert.throws(()=>d.save('g','c','send',1));d.remove('g','c','send');assert.equal(d.get('g','c','send'),undefined);assert.equal(d.get('g','c','view')?.state,1);}finally{d.close();}});
