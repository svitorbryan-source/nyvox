import { REST, Routes } from 'discord.js';
import { definitions } from './commands.ts';
import { required } from './config.ts';
const token=required('DISCORD_TOKEN'), app=required('DISCORD_CLIENT_ID'), guild=required('DISCORD_GUILD_ID');
if(!/^\d{17,20}$/.test(app)||!/^\d{17,20}$/.test(guild)) throw new Error('IDs do Discord inválidos.');
try {
  await new REST({version:'10'}).setToken(token).put(Routes.applicationGuildCommands(app,guild),{body:definitions.map(x=>x.toJSON())});
  console.log(`${definitions.length} comandos registrados no servidor de teste.`);
} catch { console.error('Falha no registro. Confira o token, IDs e instalação do aplicativo.'); process.exitCode=1; }
