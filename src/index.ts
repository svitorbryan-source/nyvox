import { Client, Events, GatewayIntentBits, MessageFlags, ActivityType } from 'discord.js';
import { Economy, RuleError } from './economy.ts';
import { execute } from './commands.ts';
import { required } from './config.ts';
const token=required('DISCORD_TOKEN');
const db=new Economy(process.env.DATABASE_PATH?.trim() || './data/bot.sqlite');
const client=new Client({intents:[GatewayIntentBits.Guilds],allowedMentions:{parse:[]}});
client.once(Events.ClientReady,c=>{console.log(`Online como ${c.user.tag}`); c.user.setActivity('/ajuda', {type:ActivityType.Playing});});
client.on(Events.InteractionCreate,async i=>{
  if(!i.isChatInputCommand()) return;
  try {await execute(i,db);} catch(e) {
    if(!(e instanceof RuleError)) console.error('Falha no comando:',i.commandName,e instanceof Error?e.name:'Erro');
    try {const content=e instanceof RuleError?e.message:'Não foi possível concluir o comando. Tente novamente.';
      if(i.replied || i.deferred) await i.followUp({content,flags:MessageFlags.Ephemeral});
      else await i.reply({content,flags:MessageFlags.Ephemeral});
    } catch {console.error('Não foi possível responder à interação.');}
  }
});
client.on(Events.Error,()=>console.error('Erro na conexão com o Discord.'));
for(const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,()=>{client.destroy();db.close();process.exit(0);});
try {await client.login(token);} catch {console.error('Não foi possível conectar ao Discord. Confira o token e a rede.');client.destroy();db.close();process.exitCode=1;}
