import {gzipSync} from 'node:zlib';
import {RuleError} from './economy.ts';
import type {AppDraft} from './app-render.ts';
export const APP_PREVIEW='https://nyvox-dashboard.vercel.app/app-preview.html';
export function appPreviewUrl(d:AppDraft,now=Date.now()){
 const {theme,accent,pages,style}=d.spec;
 const payload={t:now,d:{id:d.id,name:d.name,icon:d.icon,revision:d.revision,spec:{theme,accent,pages,...(style?{style}:{})}}};
 const token=gzipSync(JSON.stringify(payload),{level:9}).toString('base64url');
 const url=APP_PREVIEW+'#v1='+token;
 if(url.length>1800)throw new RuleError('Este projeto é grande demais para o link de prévia. Use Ver prévia no Discord ou exporte o ZIP.');
 return url;
}
