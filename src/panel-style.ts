import {ContainerBuilder,MediaGalleryBuilder,MediaGalleryItemBuilder,TextDisplayBuilder,SectionBuilder,ThumbnailBuilder,SeparatorBuilder,SeparatorSpacingSize,MessageFlags,escapeMarkdown} from 'discord.js';
import {readFileSync} from 'node:fs';
export const PANEL_COLOR=0xb91c1c;
export type Artwork='geral'|'recado'|'sorteio'|'ticket'|'changelog'|'microbit'|'server'|'automation'|'cloud'|'rich'|'appbuilder'|'showcase'|'sugestoes'|'eventos';
export function panelArtwork(kind:Artwork):{name:string;attachment:Buffer}|undefined{
 const customDir=new URL('../data/community-banners/',import.meta.url);
 for(const ext of ['png','jpg','webp','gif']){
  try{return {name:kind+'-nyvox.'+ext,attachment:readFileSync(new URL(kind+'.'+ext,customDir))};}catch{}
 }
 return undefined;
}
export type PanelBanner={name:string;attachment:Buffer};
export function panelHeader(kind:Artwork,title:string,thumbnail?:string,allowBanner=true,customBanner?:PanelBanner){
 const container=new ContainerBuilder().setAccentColor(0xb91c1c);
 const file=customBanner??(allowBanner?panelArtwork(kind):undefined);
 if(file)container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://'+file.name).setDescription(title)));
 const heading=new TextDisplayBuilder().setContent('## 🎄 '+escapeMarkdown(title));
 if(thumbnail)container.addSectionComponents(new SectionBuilder().addTextDisplayComponents(heading).setThumbnailAccessory(new ThumbnailBuilder().setURL(thumbnail)));
 else container.addTextDisplayComponents(heading);
 container.addSeparatorComponents(panelSeparator()).addTextDisplayComponents(new TextDisplayBuilder().setContent('-# ❄️ Edição de Natal • Nyvox 🎁'));
 return {container,files:file?[file]:[]};
}
export function panelSeparator(){return new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);}
export function panelText(content:string){return new TextDisplayBuilder().setContent(content);}

// Staff panel notices follow the same V2-only format as the published panels.
export function staffPanelNotice(title:string,body:string){
 const container=new ContainerBuilder().addTextDisplayComponents(panelText('## '+escapeMarkdown(title))).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText(body));
 return {components:[container],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:{parse:[] as []}};
}
