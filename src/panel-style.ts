import {ContainerBuilder,MediaGalleryBuilder,MediaGalleryItemBuilder,TextDisplayBuilder,SectionBuilder,ThumbnailBuilder,SeparatorBuilder,SeparatorSpacingSize,MessageFlags,escapeMarkdown} from 'discord.js';
import {readFileSync} from 'node:fs';
export const PANEL_COLOR=0xc4c4c4;
export type Artwork='geral'|'recado'|'sorteio'|'ticket'|'changelog'|'microbit'|'server'|'automation'|'cloud'|'rich'|'appbuilder'|'showcase'|'sugestoes'|'eventos';
const art:Record<Artwork,string[]>={
 geral:['Nyvox-banner.png','geral-nyvox.png','geral-nyvox.jpg'],
 recado:['file_00000000688c820eb50df7d0d39a7435.png','recado-nyvox.png','recado-nyvox.jpg'],
 sorteio:['file_000000002c54820ea5d8b3402c5b1303.png','sorteio-nyvox.png','sorteio-nyvox.jpg'],
 ticket:['file_000000005f28820e84dcfaa2abaf759c.png','geral-nyvox.png','geral-nyvox.jpg'],
 changelog:['file_00000000b160820e842df05c47f4e210.png','recado-nyvox.png','recado-nyvox.jpg'],
 microbit:['file_000000005d74820eb831562c53ca5a10.png','Nyvox-banner.png'],
 appbuilder:['nyvox-app-builder.png'],
 showcase:['nyvox-showcase.png'],
 sugestoes:['nyvox-sugestoes.png'],
 eventos:['nyvox-eventos.png'],
 rich:['nyvox-rich.png','file_00000000a634820e8c3312cc5aaac895.png','Nyvox-banner.png'],
 cloud:['nyvox-cloud.png','file_000000005f10820eb28ec965c82042ac.png'],
 automation:['automation-builder.png','file_000000000b38820ea2d96f1c9aa1e9bc.png'],
 server:['server-builder.png','file_0000000000a4820e921d1be9f4ecea65.png','Nyvox-banner.png','geral-nyvox.png','geral-nyvox.jpg']
};
export function panelArtwork(kind:Artwork){
 const customDir=new URL('../data/community-banners/',import.meta.url);
 for(const ext of ['png','jpg','webp','gif']){
  try{
   const customName=kind+'.'+ext;
   const customBytes=readFileSync(new URL(customName,customDir));
   return {name:kind+'-nyvox.'+ext,attachment:customBytes};
  }catch{}
 }
 for(const source of art[kind]){
  try{return {name:kind+'-nyvox.'+(source.endsWith('.jpg')?'jpg':'png'),attachment:readFileSync(new URL('../assets/'+source,import.meta.url))};}catch{}
 }
 return undefined;
}
export function panelHeader(kind:Artwork,title:string,thumbnail?:string,allowBanner=true){
 const container=new ContainerBuilder();
 const file=allowBanner?panelArtwork(kind):undefined;
 if(file)container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://'+file.name).setDescription(title)));
 const heading=new TextDisplayBuilder().setContent('## '+escapeMarkdown(title));
 if(thumbnail)container.addSectionComponents(new SectionBuilder().addTextDisplayComponents(heading).setThumbnailAccessory(new ThumbnailBuilder().setURL(thumbnail)));
 else container.addTextDisplayComponents(heading);
 return {container,files:file?[file]:[]};
}
export function panelSeparator(){return new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);}
export function panelText(content:string){return new TextDisplayBuilder().setContent(content);}

// Staff panel notices follow the same V2-only format as the published panels.
export function staffPanelNotice(title:string,body:string){
 const container=new ContainerBuilder().addTextDisplayComponents(panelText('## '+escapeMarkdown(title))).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText(body));
 return {components:[container],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:{parse:[] as []}};
}
