import {readFileSync} from 'node:fs';
export const VERSION:string=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
export const RELEASE={version:'2.1.0',pt:[
 'Novo painel de tickets com banner, seções profissionais e menu de atendimento.',
 'Atendimento exclusivamente pela equipe: opções e comandos de IA removidos.',
 'Changelogs publicados automaticamente após uma atualização.',
 'Encerramento definitivo e privacidade dos tickets preservados.'
],en:[
 'New ticket panel with a banner, professional sections and a support menu.',
 'Human support only: AI options and commands removed.',
 'Automatic changelogs after each release.',
 'Permanent ticket closure and private access preserved.'
]} as const;
export function releaseReady(){return RELEASE.version===VERSION;}
export function versionCompare(a:string,b:string){
 const pa=a.split('.').map(Number),pb=b.split('.').map(Number);
 if(!/^\d+\.\d+\.\d+$/.test(a)||!/^\d+\.\d+\.\d+$/.test(b))return null;
 for(let i=0;i<3;i++)if(pa[i]!==pb[i])return pa[i]>pb[i]?1:-1;
 return 0;
}
