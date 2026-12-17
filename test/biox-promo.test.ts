import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bannerURL,safeBannerURL,imageExt,bioxPromoPayload,promoAuthorized,bioxPromoCommand,bioxUpdateText} from '../src/biox-promo.ts';
import {BIOX_URL} from '../src/biox.ts';
const url='https://cdn.discordapp.com/attachments/123456789012345678/123456789012345679/banner.png?ex=abc';
test('banner original extraído de galeria ou anexo, apenas CDN autorizado',()=>{
 assert.equal(bannerURL({attachments:[],images:[],components:[{type:17,components:[{type:12,items:[{media:{url}}]}]}]}),url);
 assert.equal(bannerURL({attachments:[url],images:[],components:[]}),url);
 assert.equal(safeBannerURL('https://cdn.discordapp.com.evil.example/attachments/123456789012345678/123456789012345679/a.png'),null);
 assert.equal(safeBannerURL('http://cdn.discordapp.com/attachments/123456789012345678/123456789012345679/a.png'),null);
 assert.throws(()=>bannerURL({attachments:[],images:[],components:[]}));
 assert.throws(()=>bannerURL({attachments:[url,url.replace('banner.png','second.png')],images:[],components:[]}));
});
test('painel contém imagem original e botão BioX sem menções',()=>{
 const attachment=Buffer.from([137,80,78,71,13,10,26,10]);assert.equal(imageExt(attachment),'png');assert.throws(()=>imageExt(Buffer.from('<html>')));
 const p=bioxPromoPayload({attachment,name:'biox-banner.png'},'## BioX V82\n- Melhorias de desempenho');const s=JSON.stringify(p.components.map(c=>c.toJSON()));
 assert(s.includes('BioX V82'));assert(s.includes('Melhorias de desempenho'));assert(!s.includes('Vexora'));assert(s.includes('Acessar BioX'));assert(s.includes(BIOX_URL));assert(s.includes('attachment://biox-banner.png'));assert.equal(p.files[0].attachment,attachment);assert.deepEqual(p.allowedMentions.parse,[]);
 assert.throws(()=>promoAuthorized('123456789012345678',true,'biox','g'));assert.throws(()=>promoAuthorized('1339727259300397178',false,'biox','g'));assert.doesNotThrow(()=>promoAuthorized('1339727259300397178',true,'geral',process.env.VEXORA_GUILD_ID?.trim()||'g'));
});

test('comando de divulgação BioX preserva consultas públicas e menções',()=>{
 assert.equal(bioxPromoCommand('.biox','📌・biox',true),true);
 assert.equal(bioxPromoCommand('.biox','geral',true),false);
 assert.equal(bioxPromoCommand('.biox','biox',false),false);
 assert.equal(bioxPromoCommand('.biox <@123456789012345678>','biox',true),false);
 assert.equal(bioxPromoCommand('.parceriabiox','biox',true),true);
});
test('divulgação BioX não carrega banner padrão; banner opcional exige anexo explícito',()=>{
 const p=bioxPromoPayload(undefined,'Atualização disponível.');assert.equal(p.components.length,1);assert.equal(p.files.length,0);const c=p.components[0].toJSON();assert.equal(c.type,17);assert.equal(c.accent_color,undefined);assert.notEqual(c.components[0].type,12);assert(!JSON.stringify(c).includes('attachment://'));
 const attachment=Buffer.from([137,80,78,71,13,10,26,10]);const withBanner=bioxPromoPayload({attachment,name:'biox-banner.png'},'Atualização disponível.');assert.equal(withBanner.files.length,1);assert(JSON.stringify(withBanner.components[0].toJSON()).includes('attachment://biox-banner.png'));
});

test('texto livre multilinha, sem título ou mensagem fixos',()=>{
 const content='.biox ## BioX V82\n- Novo editor\n- Correções';
 assert.equal(bioxPromoCommand(content,'biox',true),true);
 assert.equal(bioxPromoCommand(content,'biox',false),true); // explicit authorization error, not profile parser
 assert.equal(bioxPromoCommand(content,'geral',true),true);
 assert.equal(bioxPromoCommand(content,'📢・atualizações-biox',true),true);
 assert.equal(bioxPromoCommand(content,'geral',false),true);
 assert.equal(bioxUpdateText(content),'## BioX V82\n- Novo editor\n- Correções');
 assert.throws(()=>bioxUpdateText('.biox'));
 assert.throws(()=>bioxUpdateText('.biox '+'a'.repeat(1801)));
 assert.equal(bioxPromoCommand('.biox <@!123456789012345678>','biox',true),false);
 assert.equal(bioxUpdateText('.parceriabiox Novidade'),'Novidade');
});

test('texto de anúncio não é encaminhado para a consulta de perfis',()=>{
 for(const channel of ['biox','📢・atualizações-biox','geral']){
  assert.equal(bioxPromoCommand('.biox Nova atualização',channel,true),true);
  assert.equal(bioxPromoCommand('.biox <@123456789012345678>',channel,true),false);
  assert.equal(bioxPromoCommand('.biox <@!123456789012345678>',channel,false),false);
 }
 assert.equal(bioxPromoCommand('.biox','geral',false),false);
 assert.throws(()=>promoAuthorized('123456789012345678',true,'geral','g'));
});
