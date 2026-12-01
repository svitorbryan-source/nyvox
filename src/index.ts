import { Client, Events, GatewayIntentBits, MessageFlags, ActivityType, PermissionFlagsBits } from 'discord.js';
import { Economy, RuleError } from './economy.ts';
import { execute, runCommand, embed } from './commands.ts';
import { giveawayButton, giveawayView, brandedPayload } from './views.ts';
import { Giveaways } from './giveaways.ts';
import { parsePrefix } from './prefix.ts';
import { required } from './config.ts';
const token=required('DISCORD_TOKEN');
const path=process.env.DATABASE_PATH?.trim() || './data/bot.sqlite';
const db=new Economy(path);
const giveaways=new Giveaways(path);
const client=new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildMessages,GatewayIntentBits.MessageContent],allowedMentions:{parse:[]}});
client.once(Events.ClientReady,c=>{console.log(`Online como ${c.user.tag}`); c.user.setActivity('.ajuda | /ajuda', {type:ActivityType.Playing});});
client.on(Events.InteractionCreate,async i=>{
  if(i.isButton()&&i.customId.startsWith('nyvox:join:')){
    try{
      if(!i.guildId||i.user.bot)throw new RuleError('Participação inválida.');
      const id=i.customId.slice('nyvox:join:'.length);
      if(!/^\d{17,20}$/.test(id))throw new RuleError('Sorteio inválido.');
      const row=giveaways.get(i.guildId,id);
      if(!row)throw new RuleError('Este sorteio não está disponível neste servidor.');
      const n=giveaways.join(i.guildId,id,i.user.id);
      await i.reply({embeds:[embed('✅ Participação confirmada','Você está concorrendo! Total de participantes: **'+n+'**.')],flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}});
    }catch(e){
      if(!i.replied)await i.reply({content:e instanceof RuleError?e.message:'Não foi possível participar. Tente novamente.',flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}}).catch(()=>{});
    }
    return;
  }
  if(!i.isChatInputCommand()) return;
  try {await execute(i,db,giveaways);} catch(e) {
    if(!(e instanceof RuleError)) console.error('Falha no comando:',i.commandName,e instanceof Error?e.name:'Erro');
    try {const content=e instanceof RuleError?e.message:'Não foi possível concluir o comando. Tente novamente.';
      if(i.replied || i.deferred) await i.followUp({embeds:[embed('Não foi possível concluir',content)],flags:MessageFlags.Ephemeral});
      else await i.reply({embeds:[embed('Não foi possível concluir',content)],flags:MessageFlags.Ephemeral});
    } catch {console.error('Não foi possível responder à interação.');}
  }
});
client.on(Events.MessageCreate,async m=>{
  if(!m.inGuild() || m.author.bot || m.webhookId || m.system) return;
  if(!m.content.startsWith('.')){try{if(m.content.trim().length>=5)db.activity(m.guildId,m.author.id);}catch{console.error('Falha ao registrar atividade.');}return;}
  try {
    const parsed=parsePrefix(m.content);
    if(!parsed) return;
    const target=parsed.targetId?m.mentions.users.get(parsed.targetId):undefined;
    if(parsed.targetId && !target) throw new RuleError('Mencione um membro válido.');
    const attach=m.channel.permissionsFor(client.user!.id)?.has(PermissionFlagsBits.AttachFiles)??false;
    await runCommand({
      guildId:m.guildId,user:m.author,id:m.id,commandName:parsed.name,ping:client.ws.ping,
      target,amount:parsed.amount,item:parsed.item,play:parsed.play,
      channelId:m.channelId,winners:parsed.winners,canManageGuild:m.member?.permissions.has(PermissionFlagsBits.ManageGuild)??false,guildCount:client.guilds.cache.size,memberCount:m.guild.memberCount,
      minutes:parsed.minutes,time:parsed.time,prize:parsed.prize,code:parsed.code,category:parsed.category,message:parsed.message,
      reply:(embed,components=[])=>m.reply({...brandedPayload(embed,attach),components,allowedMentions:{parse:[],repliedUser:false}}),
      notice:async embed=>{
        if(!m.deletable)throw new RuleError('Para publicar sem mostrar seu comando, conceda ao Nyvox a permissão Gerenciar mensagens neste canal. Você também pode usar /recado.');
        if(!m.channel.isSendable())throw new RuleError('Não é possível publicar neste canal.');
        await m.channel.send({...brandedPayload(embed,attach),allowedMentions:{parse:[]}});
        try{await m.delete();}catch{
          await m.reply({content:'Recado publicado, mas não consegui apagar seu comando. Apague-o manualmente.',allowedMentions:{parse:[],repliedUser:false}}).catch(()=>{});
        }
      },
    },db,giveaways);
    if(parsed.name!=='missoes')db.activity(m.guildId,m.author.id);
  } catch(e) {
    if(!(e instanceof RuleError)) console.error('Falha no comando de prefixo:',e instanceof Error?e.name:'Erro');
    try {await m.reply({embeds:[embed('Não foi possível concluir',e instanceof RuleError?e.message:'Tente novamente em instantes.')],allowedMentions:{parse:[],repliedUser:false}});}
    catch {console.error('Não foi possível responder à mensagem.');}
  }
});
let running=false;
async function settleGiveaways(){
  if(running||!client.isReady())return;
  running=true;
  try{
    for(const due of giveaways.due()){
      try{
        const row=giveaways.finish(due.guild_id,due.id);
        const channel=await client.channels.fetch(row.channel_id);
        if(!channel?.isSendable())throw new Error('Canal indisponível');
        const result=giveawayView(row,giveaways.count(row.id),giveaways.winners(row.guild_id,row.id),giveaways.winnerCount(row.id));
        const attach='permissionsFor' in channel ? channel.permissionsFor(client.user!.id)?.has(PermissionFlagsBits.AttachFiles)??false : false;
        await channel.send({...brandedPayload(result,attach),allowedMentions:{parse:[]},nonce:row.id,enforceNonce:true});
        const post=giveaways.post(row.id);
        if(post&&channel.isTextBased()){
          try{const message=await channel.messages.fetch(post);await message.edit({...brandedPayload(result,attach),attachments:[],components:[giveawayButton(row.id,true)],allowedMentions:{parse:[]}});}catch{console.error('Não foi possível atualizar o painel do sorteio:',row.id);}
        }
        giveaways.announced(row.id);
      }catch{giveaways.retry(due.id);console.error('Não foi possível anunciar sorteio:',due.id);}
    }
  }catch{console.error('Falha ao consultar sorteios.');}
  finally{running=false;}
}
const timer=setInterval(()=>{void settleGiveaways();},15000);
timer.unref();
client.once(Events.ClientReady,()=>{void settleGiveaways();});
client.on(Events.Error,()=>console.error('Erro na conexão com o Discord.'));
for(const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,()=>{clearInterval(timer);client.destroy();giveaways.close();db.close();process.exit(0);});
try {await client.login(token);} catch {console.error('Não foi possível conectar ao Discord. Confira o token e a rede.');clearInterval(timer);client.destroy();giveaways.close();db.close();process.exitCode=1;}
