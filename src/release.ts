import {readFileSync} from 'node:fs';
export const VERSION:string=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
// Public release notes only: describe actual user-visible changes, not work performed.
// Do not list unchanged features, preserved files, GitHub, CI, tests or deployment details.
// One concise line per change, with matching translations.
export const RELEASE={version:'2.8.0',pt:[
 "App Builder Studio: 40 melhorias, 24 componentes e prévia interativa nativa no Discord.",
 "Anti-scam: expulsão automática, aviso destacado e registro público de kicks.",
 "Comandos do fundador: exclusão automática e respostas independentes do bot.",
 "Showcase e Sugestões: novos painéis, projetos, curtidas, votação e moderação.",
 "Eventos e sorteios: agenda automática, solicitações dos membros, decisões e notificações por DM."
],en:[
 "App Builder Studio: 40 improvements, 24 components and native interactive Discord previews.",
 "Anti-scam: automatic kicks, prominent warning and public kick notifications.",
 "Founder commands: automatic invocation cleanup and standalone bot responses.",
 "Showcase and Suggestions: redesigned panels, projects, likes, voting and moderation.",
 "Events and giveaways: scheduling, member requests, owner decisions and DM notifications."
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
