import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseXboxFeed} from '../src/alerts.ts';
test('RSS filtra origem, títulos e duplicatas',()=>{
 const good='<item><title><![CDATA[Free Play Days – Teste]]></title><link>https://news.xbox.com/en-us/2026/test/?source=x</link></item>';
 const evil='<item><title>Free Play Days – Fake</title><link>https://news.xbox.com.evil.example/x</link></item>';
 assert.deepEqual(parseXboxFeed('<rss>'+good+evil+good+'</rss>'),[{title:'Free Play Days – Teste',url:'https://news.xbox.com/en-us/2026/test/'}]);
});
