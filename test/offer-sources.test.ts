import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseEpic,parseNitro,parseSteam} from '../src/offer-sources.ts';
const now=Date.parse('2026-12-01T12:00:00Z');
const promo={startDate:'2026-11-30T12:00:00Z',endDate:'2026-12-02T12:00:00Z',discountSetting:{discountPercentage:0}};
const game={id:'a',title:'Jogo A',productSlug:'jogo-a/home',price:{totalPrice:{originalPrice:1000,discountPrice:0}},promotions:{promotionalOffers:[{promotionalOffers:[promo]}]}};
const epic=(...elements:unknown[])=>({data:{Catalog:{searchStore:{elements}}}});
test('Epic exige desconto integral ativo e preço original positivo',()=>{
 const offers=parseEpic(epic(game,game,{...game,id:'b',price:{totalPrice:{originalPrice:0,discountPrice:0}}},{...game,id:'c',promotions:{upcomingPromotionalOffers:[{promotionalOffers:[promo]}]}},{...game,id:'d',productSlug:'https://evil.example'}),now);
 assert.equal(offers.length,1);assert.equal(offers[0].url,'https://store.epicgames.com/pt-BR/p/jogo-a');assert.equal(offers[0].expires,Date.parse(promo.endDate));
 assert.equal(parseEpic(epic(game),Date.parse(promo.endDate)).length,0);
});
test('Nitro aceita somente artigos recentes oficiais e não promete oferta gratuita',()=>{
 const a={id:123456789,title:'1 mês de Discord Nitro – Promoção',created_at:'2026-11-30T00:00:00Z',draft:false,html_url:'https://support.discord.com/hc/pt-br/articles/123456789-Promo'};
 assert.equal(parseNitro({articles:[a,a,{...a,id:123456780,html_url:'https://support.discord.com.evil.example/hc/pt-br/articles/123456780'},{...a,created_at:'2026-11-01T00:00:00Z'}]},now).length,1);
 assert.match(parseNitro({articles:[a]},now)[0].note,/Não garante/);
 assert.equal(parseNitro({articles:[{...a,title:'Nitro Offers Eligibility Guide'}]},now).length,0);
});
test('Steam exclui títulos sempre gratuitos, descontos parciais e entradas inválidas',()=>{
 const a={id:123,name:'Jogo',type:0,discount_percent:100,original_price:1000,final_price:0};
 assert.equal(parseSteam({specials:{items:[a,a,{...a,id:124,discount_percent:50},{...a,id:125,original_price:0},{...a,id:'bad'}]}}).length,1);
 assert.equal(parseSteam({specials:{items:[a]}})[0].url,'https://store.steampowered.com/app/123/');
});
