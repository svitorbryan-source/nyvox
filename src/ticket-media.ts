import type {Attachment} from 'discord.js';
export class MediaError extends Error {}
export type MediaInput={kind:'image';dataUrl:string}|{kind:'text';text:string};
const IMAGE_LIMIT=3*1024*1024,TEXT_LIMIT=16*1024;
const IMAGE_EXT=/\.(png|jpe?g|webp)$/i;
const TEXT_EXT=/\.(txt|md|csv|json|log|ts|tsx|js|jsx|py|java|c|cpp|h|cs|go|rs|sql|html|css|xml|yaml|yml|toml|sh)$/i;
export function attachmentKind(name:string,size:number,url:string){
 const image=IMAGE_EXT.test(name),text=TEXT_EXT.test(name);
 if(!Number.isInteger(size)||size<1||size>(image?IMAGE_LIMIT:TEXT_LIMIT)||(!image&&!text))throw new MediaError('Envie uma imagem PNG/JPG/WebP de até 3 MB ou arquivo de texto/código de até 16 KB.');
 let u:URL;try{u=new URL(url);}catch{throw new MediaError('Anexo inválido.');}
 if(u.protocol!=='https:'||!['cdn.discordapp.com','media.discordapp.net'].includes(u.hostname)||u.username||u.password||u.port||!/^\/attachments\/\d+\/\d+\/[^/]+$/.test(u.pathname))throw new MediaError('Use um anexo enviado diretamente ao Discord.');
 return image?'image':'text';
}
export function imageMime(b:Buffer){
 if(b.length>=24&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
 if(b.length>=4&&b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
 if(b.length>=16&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'image/webp';
 throw new MediaError('Imagem inválida ou formato não suportado.');
}
export async function readAttachment(a:Pick<Attachment,'name'|'size'|'url'>,signal:AbortSignal,fetcher:typeof fetch=fetch):Promise<MediaInput>{
 const kind=attachmentKind(a.name,a.size,a.url),limit=kind==='image'?IMAGE_LIMIT:TEXT_LIMIT;
 const r=await fetcher(a.url,{signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),redirect:'error'});
 if(!r.ok||!r.body)throw new MediaError('Não consegui baixar o anexo. Envie novamente.');
 const declared=Number(r.headers.get('content-length')??0);
 if(declared>limit){await r.body.cancel();throw new MediaError('Anexo excede o limite.');}
 const reader=r.body.getReader();let n=0;const chunks:Buffer[]=[];
 try{while(true){const v=await reader.read();if(v.done)break;n+=v.value.byteLength;if(n>limit)throw new MediaError('Anexo excede o limite.');chunks.push(Buffer.from(v.value));}}
 finally{await reader.cancel().catch(()=>{});}
 const bytes=Buffer.concat(chunks,n);
 if(kind==='image')return {kind,dataUrl:'data:'+imageMime(bytes)+';base64,'+bytes.toString('base64')};
 let text:string;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw new MediaError('Arquivo não é texto UTF-8 válido.');}
 if(!text.trim()||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text))throw new MediaError('Arquivo de texto inválido.');
 return {kind,text};
}
