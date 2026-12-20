import {privateTextPanel} from './container-view.ts';
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,MessageFlags,ModalBuilder,TextInputBuilder,TextInputStyle,escapeMarkdown} from 'discord.js';
import type {ButtonInteraction,ModalSubmitInteraction} from 'discord.js';
import {panelHeader,panelText,panelSeparator} from './panel-style.ts';
import {projectZip} from './project-zip.ts';
import {RuleError} from './economy.ts';

const runner="import {readFileSync} from 'node:fs';\nimport RPC from 'discord-rpc';\nconst config=JSON.parse(readFileSync(new URL('./presence.json',import.meta.url),'utf8'));\nif(!/^[0-9]{17,20}$/.test(config.applicationId))throw new Error('Application ID inválido');\nconst rpc=new RPC.Client({transport:'ipc'});\nlet stopping=false;\nasync function stop(code=0){\n if(stopping)return;stopping=true;\n const deadline=setTimeout(()=>process.exit(code),3000);\n try{await rpc.clearActivity();}catch{}\n try{await rpc.destroy();}catch{}\n clearTimeout(deadline);process.exit(code);\n}\nprocess.once('SIGINT',()=>void stop());\nprocess.once('SIGTERM',()=>void stop());\ntry{\n await rpc.login({clientId:config.applicationId});\n const a=config.activity;\n const activity={details:a.details||undefined,state:a.state||undefined,largeImageKey:a.largeImageKey||undefined,smallImageKey:a.smallImageKey||undefined,buttons:a.buttons?.length?a.buttons:undefined,startTimestamp:config.timer?new Date():undefined,instance:false};\n await rpc.setActivity(activity);\n console.log('Atividade enviada ao Discord local. Confira seu perfil. Ctrl+C encerra.');\n}catch{\n console.error('Não foi possível ativar. Abra o Discord desktop, confira o Application ID e as configurações de atividade.');\n await stop(1);\n}\n";
const button=(id:string,label:string,primary=false)=>new ButtonBuilder().setCustomId('nyvox:rich:'+id).setLabel(label).setStyle(primary?ButtonStyle.Primary:ButtonStyle.Secondary);
export function richPanel(allowBanner=true,customBanner?:{name:string;attachment:Buffer}){
 const {container,files}=panelHeader('rich','Nyvox Rich',undefined,allowBanner,customBanner);
 container.addTextDisplayComponents(panelText('Personalize sua atividade no Discord.')).addSeparatorComponents(panelSeparator()).addTextDisplayComponents(panelText('**Rich Presence** — Textos, imagens por link, cronômetro e botões personalizados.')).addTextDisplayComponents(panelText('-# Integração local para computador. Android em desenvolvimento.')).addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(button('configure','Configurar Rich',true),button('guide','Como usar'),button('stop','Encerrar atividade')));
 return {components:[container],files,flags:MessageFlags.IsComponentsV2 as const,allowedMentions:{parse:[] as []}};
}
function clean(v:string,max:number){
 const s=v.trim();
 if(s.length>max||/[\x00-\x1f\x7f]/.test(s)||/\bmfa\.[\w-]{20,}|\b[\w-]{20,}\.[\w-]{6,}\.[\w-]{20,}\b/i.test(s))throw new RuleError('Campo inválido. Não envie credenciais.');
 return s;
}
function url(v:string){
 const s=clean(v,512);
 let u:URL;try{u=new URL(s);}catch{throw new RuleError('Informe links HTTPS válidos.');}
 if(u.protocol!=='https:'||u.username||u.password||!u.hostname.includes('.'))throw new RuleError('Informe links HTTPS válidos.');
 return u.href;
}
export function richConfig(applicationId:string,details:string,state:string,images:string,links:string){
 if(!/^\d{17,20}$/.test(applicationId.trim()))throw new RuleError('Use o Application ID público, não o token.');
 const d=clean(details,128),s=clean(state,128);
 if((d&&d.length<2)||(s&&s.length<2))throw new RuleError('Textos precisam de pelo menos 2 caracteres.');
 const keys=images.trim()?images.trim().split(/\r?\n/):[];
 if(keys.length>2)throw new RuleError('Informe até duas imagens, uma por linha.');
 const assets=keys.map(k=>{
  const value=k.trim();
  if(/^[a-zA-Z0-9_-]{1,128}$/.test(value))return value;
  if(!/^https:\/\//i.test(value))throw new RuleError('Use o link HTTPS direto da imagem ou uma chave cadastrada.');
  return url(value);
 });
 const lines=links.trim()?links.trim().split(/\r?\n/):[];
 if(lines.length>2)throw new RuleError('Use até dois botões.');
 const buttons=lines.map(line=>{const idx=line.indexOf('|');if(idx<1)throw new RuleError('Use o formato Nome | https://site.com');const label=clean(line.slice(0,idx),32);if(!label)throw new RuleError('Informe um nome para o botão.');return {label,url:url(line.slice(idx+1))};});
 return {applicationId:applicationId.trim(),timer:true,activity:{details:d,state:s,largeImageKey:assets[0]??'',smallImageKey:assets[1]??'',buttons}};
}
export function richArchive(config:ReturnType<typeof richConfig>){
 return projectZip([{path:'presence.json',content:JSON.stringify(config,null,2)},{path:'package.json',content:JSON.stringify({name:'nyvox-rich-local',version:'1.0.0',private:true,type:'module',scripts:{start:'node rich.mjs'},dependencies:{'discord-rpc':'4.0.1'}},null,2)},{path:'rich.mjs',content:runner},{path:'README.md',content:'# Nyvox Rich\nComputador Windows, macOS ou Linux com Node.js e Discord desktop aberto.\n1. Extraia todos os arquivos.\n2. Abra um terminal na pasta, execute npm install e depois npm start.\n3. Confira sua atividade no perfil; Ctrl+C encerra. Edite presence.json para mudar dados e timer (true/false), então reinicie.\nO nome mostrado depende da aplicação registrada pelo Application ID. Imagens aceitam links HTTPS públicos e diretos (PNG, JPG, GIF ou WebP) ou chaves cadastradas nessa aplicação. Links privados ou expirados podem não funcionar. Não use tokens ou senhas. O cliente usa RPC local, não envia credenciais ao Nyvox. Não funciona como serviço 24/7 remoto nem como APK Android.\n'}]);
}
function modal(actor:string,appId:string){
 const field=(id:string,label:string,max:number,placeholder:string,paragraph=false)=>new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(paragraph?TextInputStyle.Paragraph:TextInputStyle.Short).setMaxLength(max).setRequired(false).setPlaceholder(placeholder);
 return new ModalBuilder().setTitle('Configurar Rich').setCustomId('nyvox:rich:submit:'+actor).addComponents(
 new ActionRowBuilder<TextInputBuilder>().addComponents(field('app','Application ID público (não é token)',20,'ID da aplicação').setValue(appId)),
 new ActionRowBuilder<TextInputBuilder>().addComponents(field('details','Descrição',128,'Desenvolvendo projetos')),
 new ActionRowBuilder<TextInputBuilder>().addComponents(field('state','Status',128,'Vexora Community')),
 new ActionRowBuilder<TextInputBuilder>().addComponents(field('images','Imagens (links ou chaves, 1 por linha)',1030,'https://site.com/imagem.png\nhttps://site.com/logo.png',true)),
 new ActionRowBuilder<TextInputBuilder>().addComponents(field('links','Botões (Nome | URL, um por linha)',1100,'Meu perfil | https://example.com',true)));
}
export async function richInteraction(i:ButtonInteraction|ModalSubmitInteraction){
 if(!i.customId.startsWith('nyvox:rich:'))return false;
 const reply=async(content:string)=>{await i.reply(privateTextPanel({content}));};
 try{
  if(!i.inGuild())throw new RuleError('Use o painel em um servidor.');
  const [,,action,actor,...rest]=i.customId.split(':');
  if(rest.length)throw new RuleError('Ação inválida.');
  if(i.isButton()&&!actor){
   if(action==='configure'){await i.showModal(modal(i.user.id,i.applicationId));return true;}
   if(action==='guide'){await reply('**Como usar**\nConfigure o Rich e baixe o ZIP privado. No computador com Node.js e Discord desktop, extraia o ZIP, execute `npm install` e `npm start`. Cole links HTTPS públicos das imagens, um por linha (grande e pequena), ou use chaves cadastradas. O nome depende da aplicação registrada. Android ainda não disponível. Nenhum token necessário.');return true;}
   if(action==='stop'){await reply('Para encerrar, pressione Ctrl+C no cliente local do Nyvox Rich. O painel não controla a sessão do seu dispositivo remotamente.');return true;}
  }
  if(i.isModalSubmit()&&action==='submit'&&actor===i.user.id){
   const get=(key:string)=>i.fields.getTextInputValue(key);
   const c=richConfig(get('app')||i.applicationId,get('details'),get('state'),get('images'),get('links'));
   const a=c.activity;
   await i.reply(privateTextPanel({content:'## Sua configuração Rich\n**Descrição:** '+escapeMarkdown(a.details||'—')+'\n**Status:** '+escapeMarkdown(a.state||'—')+'\n**Botões:** '+a.buttons.length+' • Cronômetro ligado\n\nBaixe o ZIP e siga o README.md no computador. Esta é uma prévia; a atividade só será enviada ao abrir o cliente local.',files:[{name:'nyvox-rich.zip',attachment:richArchive(c)}]}));return true;
  }
  throw new RuleError('Ação inválida.');
 }catch(e){if(!i.replied&&!i.deferred)await reply(e instanceof RuleError?e.message:'Não foi possível configurar a atividade.').catch(()=>{});}
 return true;
}
