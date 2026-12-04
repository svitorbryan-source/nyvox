import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bannerURL,safeBannerURL,imageExt,bioxPromoPayload,promoAuthorized} from '../src/biox-promo.ts';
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
 const p=bioxPromoPayload({attachment,name:'vexora-biox.png'});const s=JSON.stringify(p.components.map(c=>c.toJSON()));
 assert(s.includes('Vexora × BioX'));assert(s.includes('Criar meu perfil'));assert(s.includes(BIOX_URL));assert(s.includes('attachment://vexora-biox.png'));assert.equal(p.files[0].attachment,attachment);assert.deepEqual(p.allowedMentions.parse,[]);
 assert.throws(()=>promoAuthorized('123456789012345678',true,'biox','g'));assert.throws(()=>promoAuthorized('1339727259300397178',false,'biox','g'));assert.throws(()=>promoAuthorized('1339727259300397178',true,'geral','g'));
});
