import {RuleError} from './economy.ts';
export const SOURCES=[
 ['Epic Games','https://store.epicgames.com/pt-BR/free-games'],
 ['Discord Nitro','https://support.discord.com/hc/en-us/articles/42344057369623-Discord-Nitro-Offers-Promotions-Eligibility-Guide'],
 ['Xbox Free Play Days','https://news.xbox.com/en-us/tag/free-play-days/'],
 ['Steam','https://store.steampowered.com/search/?specials=1'],
] as const;
export function parseOffer(input:string){
 const [link,...words]=input.trim().split(/\s+/);let url:URL;
 try{url=new URL(link);}catch{throw new RuleError('Informe um link oficial válido.');}
 const hosts=new Set(['store.epicgames.com','www.epicgames.com','support.discord.com','discord.com','news.xbox.com','www.xbox.com','store.steampowered.com']);
 if(url.protocol!=='https:'||!hosts.has(url.hostname)||url.username||url.password||url.port)throw new RuleError('Use apenas links HTTPS das fontes oficiais.');
 const text=words.join(' ').trim();if(!text||text.length>400)throw new RuleError('Informe uma descrição de até 400 caracteres.');
 return {url:url.href,text};
}
