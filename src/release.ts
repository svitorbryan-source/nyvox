import {readFileSync} from 'node:fs';
export const VERSION:string=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
// Public release notes only: describe actual user-visible changes, not work performed.
// Do not list unchanged features, preserved files, GitHub, CI, tests or deployment details.
// One concise line per change, with matching translations.
export const RELEASE={version:'2.6.0',pt:[
 'Nyvox Rich: configuração de Rich Presence e cliente local para computador.',
 'Imagens do Rich Presence por links HTTPS ou chaves cadastradas.',
 'Central de ajuda mais compacta, com navegação por categorias.'
],en:[
 'Nyvox Rich: Rich Presence configuration and a local desktop client.',
 'Rich Presence images via HTTPS links or registered asset keys.',
 'More compact help center with category navigation.'
]} as const;
export function validReleaseNotes(notes:{pt:readonly string[];en:readonly string[]}){
 return notes.pt.length>0&&notes.pt.length<=5&&notes.pt.length===notes.en.length&&[notes.pt,notes.en].every(lines=>new Set(lines).size===lines.length&&lines.every(line=>line===line.trim()&&line.length>0&&line.length<=100&&!/[\r\n\x60]/.test(line)));
}
export function releaseReady(){return RELEASE.version===VERSION&&validReleaseNotes(RELEASE);}
export function versionCompare(a:string,b:string){
 const pa=a.split('.').map(Number),pb=b.split('.').map(Number);
 if(!/^\d+\.\d+\.\d+$/.test(a)||!/^\d+\.\d+\.\d+$/.test(b))return null;
 for(let i=0;i<3;i++)if(pa[i]!==pb[i])return pa[i]>pb[i]?1:-1;
 return 0;
}
