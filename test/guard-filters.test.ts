import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SpamWindow,hasExternalLink} from '../src/guard-filters.ts';
test('spam threshold, isolation and expiry',()=>{const w=new SpamWindow();for(let i=0;i<5;i++)assert(!w.hit('a',1000+i*100));assert(w.hit('a',1500));assert(w.hit('a',1600));assert(!w.hit('b',1600));assert(!w.hit('a',7000));w.prune(13000);assert(!w.hit('a',13000));});
test('external URLs and invites are blocked; official Discord links and normal text allowed',()=>{
 for(const s of ['https://example.com','www.example.org','example.com/path','https://discord.gg/test','https://discord.com/invite/test','https://discord.com.evil.net','https://discord.com@evil.net','https://unknown.invalid','[clique](https://example.org)'])assert(hasExternalLink(s),s);
 for(const s of ['oi tudo bem?','https://discord.com/channels/123/456','https://cdn.discordapp.com/attachments/123/456/image.png','https://support.discord.com/hc','contato@example.com'])assert(!hasExternalLink(s),s);
});
