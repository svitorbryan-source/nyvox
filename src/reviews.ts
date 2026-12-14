import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ModalBuilder,TextInputBuilder,TextInputStyle,ContainerBuilder,MediaGalleryBuilder,MediaGalleryItemBuilder,SectionBuilder,ThumbnailBuilder,MessageFlags,escapeMarkdown} from 'discord.js';
import {panelText,panelSeparator,panelArtwork} from './panel-style.ts';
import {RuleError} from './economy.ts';
const noMentions={parse:[] as []};
const safe=(s:string)=>escapeMarkdown(s).replace(/@/g,'@\u200b');
export function reviewRating(s:string){if(!/^[1-5]$/.test(s))throw new RuleError('Escolha uma nota de 1 a 5.');return Number(s);}
export function reviewComment(s:string){
 const text=s.trim();
 if(text.length<3||text.length>500)throw new RuleError('Escreva uma avaliação de 3 a 500 caracteres.');
 if(/https?:\/\/|www\.|discord\s*(?:\.|dot)\s*(?:gg|com\/invite)|discordapp\.com\/invite|[\u0000-\u0008\u000b-\u001f\u007f]/i.test(text))throw new RuleError('Avaliações não podem conter links ou caracteres de controle.');
 return text;
}
export function reviewPanel(name:string){
 const buttons=[1,2,3,4,5].map(n=>new ButtonBuilder().setCustomId('social:review:'+n).setLabel(String(n)).setEmoji('⭐').setStyle(ButtonStyle.Secondary));
 const c=new ContainerBuilder();\n const artwork=panelArtwork('recado');\n if(artwork)c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://'+artwork.name).setDescription('Central de avaliações')));\n c.addTextDisplayComponents(panelText('## Avalie '+safe(name)+'\nCompartilhe sua experiência com a comunidade.')).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('**Como avaliar**\nSelecione uma nota de 1 a 5 e escreva seu comentário.\nSua avaliação, nome e foto de perfil serão públicos.')).addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons)).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('-# Seja respeitoso. Sem spam, links, ofensas ou dados pessoais de terceiros. Uma avaliação a cada 24 horas.\n-# '+safe(name)+' • Central de avaliações'));
 return {components:[c],files:artwork?[artwork]:[],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
export function reviewModal(user:string,rating:number,panel:string){
 return new ModalBuilder().setCustomId('social:reviewform:'+user+':'+rating+':'+panel).setTitle('Avaliação pública — '+rating+'/5').addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('comment').setLabel('Comentário público (obrigatório)').setPlaceholder('Conte como foi sua experiência com a comunidade.').setStyle(TextInputStyle.Paragraph).setMinLength(3).setMaxLength(500).setRequired(true)));
}
export function reviewPost(guild:string,user:string,name:string,avatar:string,rating:number,comment:string,now=Date.now()){
 reviewRating(String(rating));const body=reviewComment(comment);
 const c=new ContainerBuilder().addSectionComponents(new SectionBuilder().addTextDisplayComponents(panelText('## Nova avaliação\n**'+safe(name)+'** · <@'+user+'>\n'+'★'.repeat(rating)+'☆'.repeat(5-rating)+'  **'+rating+'/5**')).setThumbnailAccessory(new ThumbnailBuilder().setURL(avatar))).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('**Comentário**\n'+safe(body))).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('-# '+safe(guild)+' • Avaliações • <t:'+Math.floor(now/1000)+':f>'));
 return {components:[c],flags:MessageFlags.IsComponentsV2 as const,allowedMentions:noMentions};
}
