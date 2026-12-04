import {readFileSync} from 'node:fs';
export const VERSION:string=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
export const RELEASE={version:'2.1.1',pt:[
 'Changelogs identificam o Nyvox como autor, com sua foto de perfil e menção sem notificação.',
 'Painel de tickets humano e publicação automática de versões preservados.'
],en:[
 'Changelogs display Nyvox as the author, with its profile picture and a silent mention.',
 'Human ticket support and automatic release posts remain available.'
]} as const;
export function releaseReady(){return RELEASE.version===VERSION;}
export function versionCompare(a:string,b:string){
 const pa=a.split('.').map(Number),pb=b.split('.').map(Number);
 if(!/^\d+\.\d+\.\d+$/.test(a)||!/^\d+\.\d+\.\d+$/.test(b))return null;
 for(let i=0;i<3;i++)if(pa[i]!==pb[i])return pa[i]>pb[i]?1:-1;
 return 0;
}
