// Minimal ZIP (stored entries), without installing dependencies or running generated code.
export type TextFile={path:string;content:string};
function crc32(data:Buffer){
 let crc=0xffffffff;
 for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
 return (crc^0xffffffff)>>>0;
}
export function safeProjectPath(path:string){
 if(path.length>120||!path||path.includes('\\')||path.includes(':'))return false;
 const parts=path.split('/');
 if(parts.length>5||parts.some(p=>!p||p==='.'||p==='..'||p.endsWith('.')||! /^[a-zA-Z0-9_.-]+$/.test(p)||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p)||['node_modules','__pycache__'].includes(p.toLowerCase())))return false;
 if(parts.some((p,i)=>p.startsWith('.')&&!(i===parts.length-1&&p==='.env.example')))return false;
 return /\.(?:js|mjs|cjs|ts|tsx|jsx|json|md|txt|html|css|py|lua|luau|toml|yaml|yml|csv|sh|ps1|ini)$/i.test(path)||parts.at(-1)==='.env.example';
}
export function projectZip(files:readonly TextFile[],maxBytes=64000){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>128000)throw new Error('Limite de tamanho inválido.');
 if(!files.length||files.length>16)throw new Error('Quantidade de arquivos inválida.');
 const local:Buffer[]=[],central:Buffer[]=[];let offset=0,total=0;
 const paths=new Set<string>();
 for(const file of files){
  const key=file.path.toLowerCase();
  if(!safeProjectPath(file.path)||paths.has(key)||[...paths].some(p=>p.startsWith(key+'/')||key.startsWith(p+'/')))throw new Error('Caminho inválido ou duplicado.');
  paths.add(key);
  const name=Buffer.from(file.path),data=Buffer.from(file.content,'utf8'),crc=crc32(data);
  total+=data.length;if(total>maxBytes)throw new Error('Projeto muito grande.');
  const a=Buffer.alloc(30);a.writeUInt32LE(0x04034b50,0);a.writeUInt16LE(20,4);a.writeUInt16LE(0x800,6);a.writeUInt16LE(33,12);a.writeUInt32LE(crc,14);a.writeUInt32LE(data.length,18);a.writeUInt32LE(data.length,22);a.writeUInt16LE(name.length,26);
  const b=Buffer.alloc(46);b.writeUInt32LE(0x02014b50,0);b.writeUInt16LE(20,4);b.writeUInt16LE(20,6);b.writeUInt16LE(0x800,8);b.writeUInt16LE(33,14);b.writeUInt32LE(crc,16);b.writeUInt32LE(data.length,20);b.writeUInt32LE(data.length,24);b.writeUInt16LE(name.length,28);b.writeUInt32LE(offset,42);
  local.push(a,name,data);central.push(b,name);offset+=a.length+name.length+data.length;
 }
 const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,directory,end]);
}
