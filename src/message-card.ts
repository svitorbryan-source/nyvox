// Local SVG-to-PNG renderer; no message text is sent to any external rendering service.
export type MessageCardData={kind:'editados'|'deletados';guild:string;channel:string;name:string;userId:string;messageId:string;channelId:string;created:number;eventTime:number;before:{text:string;attachments:number};after?:{text:string;attachments:number}};
const xml=(s:string)=>s.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
function short(s:string,n:number){const a=Array.from(s);return a.length>n?a.slice(0,n-1).join('')+'…':s;}
export function cardLines(s:string,width=46,max=22){
 const lines:string[]=[];
 for(const paragraph of s.split('\n')){
  let line='';
  for(const word of paragraph.split(/\s+/)){
   const chars=Array.from(word);
   if(chars.length>width){if(line){lines.push(line);line='';}while(chars.length>width)lines.push(chars.splice(0,width).join(''));line=chars.join('');continue;}
   if(line&&Array.from(line+' '+word).length>width){lines.push(line);line=word;}else line+=(line?' ':'')+word;
  }
  lines.push(line);
 }
 return lines.length>max?[...lines.slice(0,max-1),'… (conteúdo resumido)']:lines;
}
function date(ms:number){return Number.isFinite(ms)?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'medium',timeZone:'America/Sao_Paulo'}).format(new Date(ms)):'Não disponível';}
export function messageCardSVG(d:MessageCardData,avatar?:Buffer){
 const w=920,accent=d.kind==='editados'?'#f5ce55':'#f87171',label=d.kind==='editados'?'MENSAGEM EDITADA':'MENSAGEM APAGADA';
 const text=(x:number,y:number,s:string,size=24,color='#e6e7ec',weight=400)=>'<text x="'+x+'" y="'+y+'" font-family="DejaVu Sans, sans-serif" font-size="'+size+'" font-weight="'+weight+'" fill="'+color+'" xml:space="preserve">'+xml(s)+'</text>';
 const rect=(x:number,y:number,width:number,height:number,fill:string,r=12)=>'<rect x="'+x+'" y="'+y+'" width="'+width+'" height="'+height+'" rx="'+r+'" fill="'+fill+'"/>';
 const blocks=[{title:d.kind==='editados'?'ANTES DA EDIÇÃO':'MENSAGEM ORIGINAL',value:d.before},...(d.kind==='editados'&&d.after?[{title:'DEPOIS DA EDIÇÃO',value:d.after}]:[])];
 let y=223,body='';
 for(const b of blocks){
  const lines=cardLines(b.value.text),h=70+lines.length*33+(b.value.attachments?32:0);
  body+=rect(30,y,w-60,h,'#22242c')+rect(30,y,4,h,accent,2)+text(54,y+31,b.title,19,accent,700);
  for(const [i,line] of lines.entries())body+=text(54,y+65+i*33,line,23);
  if(b.value.attachments)body+=text(54,y+65+lines.length*33,b.value.attachments+' anexo(s) • arquivos não reproduzidos',17,'#a6a9b6');
  y+=h+14;
 }
 const h=y+139;
 const image=avatar&&avatar.length<=131072&&avatar.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'<defs><clipPath id="avatar"><circle cx="74" cy="158" r="36"/></clipPath></defs><image x="38" y="122" width="72" height="72" clip-path="url(#avatar)" href="data:image/png;base64,'+avatar.toString('base64')+'"/>':'<circle cx="74" cy="158" r="36" fill="#373047"/>'+text(61,167,short(d.name.trim()||'?',1).toUpperCase(),26,'#ddd6fe',700);
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'">'+rect(0,0,w,h,'#13151b',22)+rect(0,0,w,7,accent,3)+text(30,43,'NYVOX / REGISTRO DE MENSAGEM',18,'#a6a9b6',700)+text(30,84,label,33,accent,700)+text(890,43,'',18)+rect(30,100,w-60,109,'#22242c')+image+text(127,135,short(d.name,42),25,'#f3f4f6',700)+text(127,165,'# '+short(d.channel,40)+'  •  '+short(d.guild,20),19,'#c4b5fd')+text(127,191,'Enviada em '+date(d.created),17,'#a6a9b6')+body+text(34,y+22,'Usuário: '+d.userId+'   •   Canal: '+d.channelId,17,'#a6a9b6')+text(34,y+49,'Mensagem: '+d.messageId,17,'#a6a9b6')+text(34,y+76,'Evento: '+date(d.eventTime),17,'#a6a9b6')+rect(30,y+91,w-60,1,'#343640',0)+text(34,y+120,'REPRODUÇÃO DO REGISTRO • NÃO É UMA CAPTURA DE TELA',16,'#a6a9b6',700)+'</svg>';
}
async function avatarBytes(raw?:string){
 if(!raw)return undefined;
 try{const u=new URL(raw);if(u.protocol!=='https:'||u.hostname!=='cdn.discordapp.com'||u.username||u.password||u.port||!/^\/(?:avatars\/\d{17,20}\/[a-zA-Z0-9_]+|embed\/avatars\/[0-9]+)\.png$/.test(u.pathname))return undefined;
  const r=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(2500)});
  if(!r.ok||!r.body||Number(r.headers.get('content-length')??0)>131072)return undefined;
  const reader=r.body.getReader(),parts:Buffer[]=[];let n=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>131072){await reader.cancel();return undefined;}parts.push(Buffer.from(value));}}finally{reader.releaseLock();}
  const data=Buffer.concat(parts);if(data.length<24||!data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||data.readUInt32BE(16)>256||data.readUInt32BE(20)>256)return undefined;
  return data;
 }catch{return undefined;}
}
let active=0;
export async function renderMessageCard(d:MessageCardData,avatarURL?:string):Promise<Buffer|undefined>{
 if(active>=2)return undefined;active++;
 try{
  const {Resvg}=await import('@resvg/resvg-js');
  const avatar=await avatarBytes(avatarURL);
  const opts={font:{loadSystemFonts:true,defaultFontFamily:'DejaVu Sans',sansSerifFamily:'DejaVu Sans'}};
  try{return new Resvg(messageCardSVG(d,avatar),opts).render().asPng();}catch{return new Resvg(messageCardSVG(d),opts).render().asPng();}
 }catch{return undefined;}finally{active--;}
}
