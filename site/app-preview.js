// The draft travels only in the URL fragment, never in a server request.
async function decodePreview(hash,now=Date.now()){
 const match=/^#v1=([A-Za-z0-9_-]{1,1800})$/.exec(hash);
 if(!match)throw Error('Abra a prévia pelo App Builder no Discord.');
 const token=match[1].replace(/-/g,'+').replace(/_/g,'/');
 const bytes=Uint8Array.from(atob(token),c=>c.charCodeAt(0));
 const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
 const chunks=[];let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>40000){await reader.cancel();throw Error('Prévia grande demais.');}chunks.push(value);}}finally{reader.releaseLock();}
 const payload=JSON.parse(await new Blob(chunks).text());
 if(!payload||!Number.isSafeInteger(payload.t)||payload.t<now-900000||payload.t>now+60000)throw Error('Link expirado. Abra uma nova prévia no Discord.');
 const d=payload.d;
 const str=(x,n)=>typeof x==='string'&&x.length<=n;
 if(!d||!str(d.id,64)||!/^[a-zA-Z0-9-]+$/.test(d.id)||!str(d.name,60)||!d.name.trim()||!Number.isSafeInteger(d.revision)||d.revision<1||!str(d.icon,500))throw Error('Projeto inválido.');
 if(d.icon){const u=new URL(d.icon);if(u.protocol!=='https:'||u.username||u.password||u.port)throw Error('Imagem inválida.');}
 const spec=d.spec;
 if(!spec||!['dark','light'].includes(spec.theme)||!/^#[0-9a-f]{6}$/i.test(spec.accent)||!Array.isArray(spec.pages)||spec.pages.length<1||spec.pages.length>5)throw Error('Projeto inválido.');
 for(const p of spec.pages){if(!p||!str(p.title,28)||!Array.isArray(p.blocks)||p.blocks.length<1||p.blocks.length>5)throw Error('Tela inválida.');
 for(const b of p.blocks){if(!b||!['text','list','checklist','notes','counter','tasks'].includes(b.type)||!str(b.title,64)||!str(b.text,280)||!Array.isArray(b.items)||b.items.length>8||!b.items.every(x=>str(x,100)))throw Error('Componente inválido.');}}
 return d;
}
if(typeof document!=='undefined'){
 (async()=>{const error=document.getElementById('error'),phone=document.getElementById('phone');try{const d=await decodePreview(location.hash);startApp(d);phone.hidden=false;error.hidden=true;}catch(e){error.textContent=e instanceof Error?e.message:'Não foi possível abrir a prévia.';}})();
}
