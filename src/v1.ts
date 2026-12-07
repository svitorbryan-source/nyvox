import {containerPayload} from './container-view.ts';
import {MessageFlags} from 'discord.js';
import {SlashCommandBuilder,PermissionFlagsBits,ChannelType,escapeMarkdown} from 'discord.js';
import type {ChatInputCommandInteraction} from 'discord.js';
import {randomInt} from 'node:crypto';
import {V1_COMMANDS,JOBS,RP_ITEMS,RP_ACTIVITIES} from './v1-catalog.ts';
import {RuleError} from './economy.ts';
import type {Economy} from './economy.ts';
import {embed} from './views.ts';
export const v1Names=new Set<string>(V1_COMMANDS.map(c=>c.name));
export const v1Definitions=V1_COMMANDS.map(c=>{
 const b=new SlashCommandBuilder().setName(c.name).setDescription(c.description).setDMPermission(false);
 if(c.name==='economia')b.setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);
 if(c.name==='fugir')b.addStringOption(o=>o.setName('resposta').setDescription('Desafio: quanto é 7 + 5?').setRequired(true).setMaxLength(20));
 if(c.option==='user')b.addUserOption(o=>o.setName('usuario').setDescription('Usuário').setRequired(false));
 if(c.option==='text'||c.option==='date'||c.option==='color')b.addStringOption(o=>o.setName('texto').setDescription(c.option==='date'?'Data ISO com fuso, ex.: 2026-12-25T20:00:00-03:00':c.option==='color'?'Cor: #8b5cf6':c.name==='escolher'?'Separe as opções por |':'Texto de até 500 caracteres').setRequired(true).setMaxLength(500));
 if(c.option==='job')b.addStringOption(o=>o.setName('profissao').setDescription('Sua profissão').setRequired(true).addChoices(...Object.entries(JOBS).map(([value,j])=>({name:j.name,value}))));
 if(c.option==='item'||c.option==='weapon'||c.option==='armor')b.addStringOption(o=>o.setName('item').setDescription('Equipamento virtual').setRequired(true).addChoices(...Object.entries(RP_ITEMS).filter(([,p])=>c.option==='item'||p.kind===c.option).map(([value,p])=>({name:p.name,value}))));
 return b;
});
export function economyPanel(){
 return embed('💸 ┃ Economia Nyvox',
 '\`\`\`\n[+] O que faz:\n\`\`\`\n> Uma cidade virtual com profissões, moedas, inventário, missões, arsenal e prisão de RP.\n\n'+
 '\`\`\`\n[+] Comece aqui:\n\`\`\`\n**1.** /entrarcidade — crie seu personagem.\n**2.** /profissao — escolha seu trabalho.\n**3.** /expediente — receba salário.\n**4.** /arsenal — veja equipamentos fictícios.\n\n'+
 '\`\`\`\n[+] Cidade e desafios:\n\`\`\`\n> /crime · /assaltar · /prisao · /fianca · /fugir\n> /pesca · /minerar · /patrulha · /mochila\n\n'+
 '\`\`\`\n[+] Regras:\n\`\`\`\n> Tudo é fictício e opcional. Moedas sem valor real; nenhum membro é atacado ou preso de verdade. Sem apostas, compras reais ou punições do Discord.').setColor(0x8b5cf6).setFooter({text:'Nyvox • Cidade RP · /ajuda'});
}
const channelBusy=new Set<string>();
async function publishEconomy(i:ChatInputCommandInteraction){
 if(!i.guild||!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild))throw new RuleError('Somente responsáveis pelo servidor podem configurar a economia.');
 if(channelBusy.has(i.guild.id))throw new RuleError('Já existe uma configuração em andamento.');
 channelBusy.add(i.guild.id);
 try{
  await i.deferReply({flags:64});
  const channels=await i.guild.channels.fetch();
  const matches=channels.filter(c=>c?.type===ChannelType.GuildText&&c.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/^[^a-z0-9]+/i,'').toLowerCase()==='economia');
  if(matches.size>1)throw new RuleError('Há mais de um canal economia. Renomeie os duplicados.');
  const me=await i.guild.members.fetchMe();
  let channel=matches.first();
  if(!channel){
   if(!me.permissions.has(PermissionFlagsBits.ManageChannels))throw new RuleError('Conceda Gerenciar canais ao Nyvox.');
   channel=await i.guild.channels.create({name:'💸・economia',type:ChannelType.GuildText,reason:'Nyvox: configuração de economia'});
  }
  if(channel.type!==ChannelType.GuildText||!channel.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))throw new RuleError('O Nyvox precisa ver e enviar embeds no canal de economia.');
  const messages=channel.permissionsFor(me)?.has(PermissionFlagsBits.ReadMessageHistory)?await channel.messages.fetch({limit:30}):null;
  const old=messages?.find(m=>m.author.id===i.client.user.id&&(m.embeds.some(e=>e.title==='💸 ┃ Economia Nyvox')||(m.flags.has(MessageFlags.IsComponentsV2)&&JSON.stringify(m.components).includes('## 💸 ┃ Economia Nyvox'))));
  const payload=containerPayload([economyPanel()]);
  if(old)await old.edit(old.flags.has(MessageFlags.IsComponentsV2)?payload:{...payload,content:null,embeds:[]});
  else await channel.send(payload);
  await i.editReply({content:'✅ Central publicada em <#'+channel.id+'>.',allowedMentions:{parse:[]}});
 }finally{channelBusy.delete(i.guild.id);}
}
const label=(id:string)=>Object.hasOwn(RP_ITEMS,id)?RP_ITEMS[id as keyof typeof RP_ITEMS].name:'Nenhum';
const job=(id:string)=>Object.hasOwn(JOBS,id)?JOBS[id as keyof typeof JOBS].name:'Entregador';
const time=(ms:number)=>'<t:'+Math.ceil(ms/1000)+':R>';
const fmt=(n:number)=>n.toLocaleString('pt-BR');
export async function runV1(i:ChatInputCommandInteraction,db:Economy){
 if(!i.guildId)throw new RuleError('Use em um servidor.');
 const g=i.guildId,u=i.user.id,n=i.commandName,c=()=>db.city(g,u),p=()=>db.profile(g,u),x=()=>db.progress(g,u);
 const send=(t:string,d:string)=>i.reply({...containerPayload([embed(t,d)]),flags:MessageFlags.Ephemeral|MessageFlags.IsComponentsV2});
 const item=()=>i.options.getString('item',true);
 switch(n){
 case 'economia':return publishEconomy(i);
 case 'entrarcidade':case 'saircidade':db.cityJoin(g,u,n==='entrarcidade');return send('🏙️ Cidade RP',n==='entrarcidade'?'Personagem ativo! Escolha /profissao.':'Personagem desativado. Seu progresso foi preservado.');
 case 'cidade':return send('🏙️ Seu personagem','**Status:** '+(c().active?'Ativo':'Inativo')+'\n**Profissão:** '+job(c().job)+'\n**Carteira:** '+fmt(p().balance)+' moedas\n**Situação:** '+(c().jail>Date.now()?'Preso até '+time(c().jail):'Livre')+'\n**Equipamento:** '+label(c().weapon));
 case 'profissao':db.cityJob(g,u,i.options.getString('profissao',true));return send('💼 Profissão escolhida',job(c().job)+' · use /expediente.');
 case 'prisao':return send('⛓️ Prisão virtual',c().jail>Date.now()?'Liberação '+time(c().jail)+'\n/fianca (60 moedas) · /fugir (desafio)':'Seu personagem está livre.');
 case 'fianca':return send('🔓 Fiança paga',fmt(db.rpBail(g,u,i.id))+' moedas virtuais. Personagem livre.');
 case 'fugir':return send('🧩 Desafio de fuga',db.rpEscape(g,u,i.id,i.options.getString('resposta',true))?'Desafio resolvido. Personagem livre!':'Resposta incorreta. Tente em cinco minutos.');
 case 'fichacriminal':return send('📋 Histórico do personagem','Ocorrências: '+c().offenses+' · Sucessos: '+c().successes+' · Falhas: '+c().failures+'\n\n'+(db.rpRecords(g,u).map(r=>escapeMarkdown(String(r.action))+' · '+time(Number(r.created))).join('\n')||'Nenhum registro.'));
 case 'procurados':return send('🚨 Ranking fictício',db.rpWanted(g).map((r,j)=>(j+1)+'. <@'+r.user_id+'> — '+r.offenses+' ocorrências RP').join('\n')||'Nenhum personagem procurado.');
 case 'arsenal':return send('🎒 Arsenal fictício',Object.values(RP_ITEMS).map(r=>r.name+' — **'+fmt(r.price)+' moedas**').join('\n')+'\n\nUse /compraritem. Itens exclusivamente virtuais.');
 case 'compraritem':case 'venderitem':{const r=db.rpTrade(g,u,item(),n==='compraritem',i.id);return send(n==='compraritem'?'🛒 Compra concluída':'💰 Venda concluída',r.name+' · '+fmt(r.price)+' moedas');}
 case 'mochila':return send('🎒 Mochila RP',db.rpItems(g,u).map(label).join('\n')||'Nenhum equipamento adquirido.');
 case 'armar':case 'desarmar':case 'protecao':{const armor=n==='protecao';const r=db.rpEquip(g,u,n==='desarmar'?'':item(),armor?'armor':'weapon');return send('🛡️ Equipamento atualizado',label(armor?r.armor:r.weapon));}
 case 'arma':return send('🎮 Equipamento ativo',label(c().weapon)+'\nProteção: '+label(c().armor));
 case 'municao':return send('🔋 Recursos virtuais',c().ammo+'/5 · /recarregar');
 case 'recarregar':return send('🔋 Recursos repostos',fmt(db.rpReload(g,u,i.id))+' moedas virtuais · 5/5.');
 case 'metas':return send('🎯 Progresso RP','Missões de risco concluídas: '+c().successes+'\nOcorrências: '+c().offenses+'\nEquipamentos: '+db.rpItems(g,u).length+'\nXP: '+x().xp);
 case 'patrimonio':return send('💎 Patrimônio virtual','Carteira: '+fmt(p().balance)+'\nBanco: '+fmt(x().bank)+'\n**Total: '+fmt(p().balance+x().bank)+' moedas**');
 case 'rankxp':return send('🏆 Ranking XP',db.rankXp(g).map((r,j)=>(j+1)+'. <@'+r.user_id+'> — '+r.xp+' XP').join('\n')||'Ainda não há XP.');
 case 'avatar':{const t=i.options.getUser('usuario')??i.user;return i.reply({...containerPayload([embed('🖼️ Avatar',escapeMarkdown(t.username)).setImage(t.displayAvatarURL({size:1024}))]),flags:MessageFlags.Ephemeral|MessageFlags.IsComponentsV2});}
 case 'userinfo':{const t=i.options.getUser('usuario')??i.user;return send('👤 Usuário','Nome: '+escapeMarkdown(t.username)+'\nID: '+t.id+'\nConta criada: '+time(t.createdTimestamp)+'\nTipo: '+(t.bot?'Bot':'Usuário'));}
 case 'serverinfo':return send('🌐 Servidor',escapeMarkdown(i.guild?.name??'Servidor')+'\nMembros: '+(i.guild?.memberCount??'—')+'\nCriado: '+time(i.guild?.createdTimestamp??Date.now())+'\nID: '+g);
 case 'timestamp':{const t=i.options.getString('texto',true);if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|[+-]\d{2}:\d{2})$/.test(t)||!Number.isFinite(Date.parse(t)))throw new RuleError('Use uma data ISO completa com fuso horário.');const code='<t:'+Math.floor(Date.parse(t)/1000)+':F>';return send('🕒 Horário',code+'\nCódigo: \`'+code+'\`');}
 case 'escolher':{const opts=i.options.getString('texto',true).split('|').map(x=>x.trim()).filter(Boolean);if(opts.length<2||opts.length>20)throw new RuleError('Informe de 2 a 20 opções separadas por |.');return send('🎯 Escolha',escapeMarkdown(opts[randomInt(opts.length)]));}
 case 'contador':{const t=i.options.getString('texto',true);return send('🔢 Contagem','Caracteres: '+Array.from(t).length+'\nPalavras: '+(t.trim()?t.trim().split(/\s+/).length:0));}
 case 'reverter':case 'maiusculas':case 'minusculas':{const t=i.options.getString('texto',true);return send('📝 Resultado',escapeMarkdown(n==='reverter'?Array.from(t).reverse().join(''):n==='maiusculas'?t.toUpperCase():t.toLowerCase()));}
 case 'hexcor':{const t=i.options.getString('texto',true);if(!/^#?[0-9a-f]{6}$/i.test(t))throw new RuleError('Informe uma cor de seis dígitos hexadecimais.');return i.reply({...containerPayload([embed('🎨 Cor','#'+t.replace('#','').toUpperCase())],[],{accent:parseInt(t.replace('#',''),16)}),flags:MessageFlags.Ephemeral|MessageFlags.IsComponentsV2});}
 default:
  if(Object.hasOwn(RP_ACTIVITIES,n)){const r=db.rpAction(g,u,n as keyof typeof RP_ACTIVITIES,i.id);return send(r.ok?'✅ Atividade concluída':'⛓️ Missão fictícia falhou',(r.ok?'Recompensa: **'+fmt(r.coins)+' moedas**':'Personagem preso até '+time(r.jail))+'\nPróxima atividade deste tipo: '+time(r.next));}
  throw new RuleError('Comando desconhecido.');
 }
}
