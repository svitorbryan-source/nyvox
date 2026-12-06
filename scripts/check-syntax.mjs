import {readdirSync} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
function walk(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):e.name.endsWith('.ts')?[join(dir,e.name)]:[]);}
const files=['src','test','scripts'].flatMap(walk);
let failed=0;
for(const file of files){const result=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});if(result.status!==0){console.error(file+': '+(result.stderr||result.error?.message||'syntax check failed'));failed++;}}
console.log('Node '+process.version+': '+files.length+' TypeScript files checked; '+failed+' failures.');
if(failed)process.exitCode=1;
