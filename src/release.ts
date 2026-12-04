import {readFileSync} from 'node:fs';
export const VERSION:string=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
export const RELEASE={version:'2.2.1',pt:[
 'Corrigida a validação de acesso aos canais de logs, com até oito cargos autorizados.',
 'Reconhecimento do cargo gerenciado do Nyvox e diagnóstico individual de permissões.',
 'Registros continuam privados; banners enviados ao GitHub preservados.'
],en:[
 'Fixed log channel access validation, supporting up to eight authorized roles.',
 'Recognizes Nyvox’s managed role and reports individual permission issues.',
 'Logs remain private; uploaded banners are preserved.'
]} as const;
export function releaseReady(){return RELEASE.version===VERSION;}
export function versionCompare(a:string,b:string){
 const pa=a.split('.').map(Number),pb=b.split('.').map(Number);
 if(!/^\d+\.\d+\.\d+$/.test(a)||!/^\d+\.\d+\.\d+$/.test(b))return null;
 for(let i=0;i<3;i++)if(pa[i]!==pb[i])return pa[i]>pb[i]?1:-1;
 return 0;
}
