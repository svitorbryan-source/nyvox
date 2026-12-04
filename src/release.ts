import {readFileSync} from 'node:fs';
export const VERSION:string=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
export const RELEASE={version:'2.2.0',pt:[
 'Sistema de logs administrativos: punições, tickets, edição, exclusão, call, AutoMod e auditoria.',
 'Avaliação de atendimento de 1 a 5 estrelas.',
 'Registros privados, sem cópia de conversas.'
],en:[
 'Staff logs for moderation, tickets, edits, deletions, voice, AutoMod and audit events.',
 'One-to-five-star support ratings.',
 'Private metadata logs without conversation copies.'
]} as const;
export function releaseReady(){return RELEASE.version===VERSION;}
export function versionCompare(a:string,b:string){
 const pa=a.split('.').map(Number),pb=b.split('.').map(Number);
 if(!/^\d+\.\d+\.\d+$/.test(a)||!/^\d+\.\d+\.\d+$/.test(b))return null;
 for(let i=0;i<3;i++)if(pa[i]!==pb[i])return pa[i]>pb[i]?1:-1;
 return 0;
}
