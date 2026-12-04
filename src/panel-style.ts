import {ContainerBuilder,MediaGalleryBuilder,MediaGalleryItemBuilder,TextDisplayBuilder,SectionBuilder,ThumbnailBuilder,SeparatorBuilder,SeparatorSpacingSize,escapeMarkdown} from 'discord.js';
import {readFileSync} from 'node:fs';
export const PANEL_COLOR=0x8b5cf6;
export function panelArtwork(kind:'geral'|'recado'){
 for(const ext of ['png','jpg']){
  const name=kind+'-nyvox.'+ext;
  try{return {name,attachment:readFileSync(new URL('../assets/'+name,import.meta.url))};}catch{}
 }
 return undefined;
}
export function panelHeader(kind:'geral'|'recado',title:string,thumbnail?:string,allowBanner=true){
 const container=new ContainerBuilder().setAccentColor(PANEL_COLOR);
 const file=allowBanner?panelArtwork(kind):undefined;
 if(file)container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://'+file.name).setDescription(title)));
 const heading=new TextDisplayBuilder().setContent('## '+escapeMarkdown(title));
 if(thumbnail)container.addSectionComponents(new SectionBuilder().addTextDisplayComponents(heading).setThumbnailAccessory(new ThumbnailBuilder().setURL(thumbnail)));
 else container.addTextDisplayComponents(heading);
 return {container,files:file?[file]:[]};
}
export function panelSeparator(){return new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);}
export function panelText(content:string){return new TextDisplayBuilder().setContent(content);}
