import {readFileSync} from 'node:fs';
export const VERSION:string=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
// Public changelogs are for ordinary members, not an engineering or administration report.
// Select only the most relevant visible changes (at most three concise lines per language).
// Omit code, repositories, Git, infrastructure, tests, deployment, staff-only commands,
// permissions, administrative workflows and other internal details. Do not announce unchanged features.
export const RELEASE={version:'2.8.7',pt:[
 "Novo painel de regras do servidor.",
 "Novo formulário de candidatura.",
 "Ferramentas de edição automática de vídeo e imagem."
],en:[
 "New server rules panel.",
 "New application form.",
 "Automatic video and image editing tools."
]} as const;
const INTERNAL=/\b(?:git(?:hub|lab)?|commits?|pull requests?|c[oó]digo(?:-fonte)?|source code|deploy(?:ment|s)?|implanta[cç][aã]o|infraestrutura|infrastructure|testes|tests|staff|moderadores|moderators|comandos?|commands?|permiss[oõ]es|permissions|administradores|administrators|sqlite|banco de dados|database)\b|(?:equipe|team)\s+(?:administrativa|de modera[cç][aã]o|commands?)|(?:comandos?|commands?)\s+(?:da equipe|for staff)/i;
export function validReleaseNotes(notes:{pt:readonly string[];en:readonly string[]}){
 return notes.pt.length>0&&notes.pt.length<=3&&notes.pt.length===notes.en.length&&[notes.pt,notes.en].every(lines=>new Set(lines).size===lines.length&&lines.every(line=>line===line.trim()&&line.length>0&&line.length<=100&&!/[\r\n\x60]/.test(line)&&!INTERNAL.test(line)));
}
export function releaseReady(){return RELEASE.version===VERSION&&validReleaseNotes(RELEASE);}
export function versionCompare(a:string,b:string){
 const pa=a.split('.').map(Number),pb=b.split('.').map(Number);
 if(!/^\d+\.\d+\.\d+$/.test(a)||!/^\d+\.\d+\.\d+$/.test(b))return null;
 for(let i=0;i<3;i++)if(pa[i]!==pb[i])return pa[i]>pb[i]?1:-1;
 return 0;
}
