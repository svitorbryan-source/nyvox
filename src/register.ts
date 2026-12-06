import { REST, Routes } from 'discord.js';
import { definitions } from './commands.ts';
import { required } from './config.ts';
import {syncGlobalCommands,commandErrorCode} from './command-sync.ts';
const token=required('DISCORD_TOKEN'),app=required('DISCORD_CLIENT_ID'),guild=process.env.DISCORD_GUILD_ID?.trim();
if(!/^\d{17,20}$/.test(app)||guild&&!/^\d{17,20}$/.test(guild))throw new Error('IDs inválidos.');
try{
 const rest=new REST({version:'10'}).setToken(token),body=definitions.map(d=>d.toJSON());
 await syncGlobalCommands(rest,app,body);
 if(guild)await rest.put(Routes.applicationGuildCommands(app,guild),{body});
 console.log(body.length+' comandos globais sincronizados.');
}catch(e){console.error('Falha ao registrar comandos: '+commandErrorCode(e)+'. Confira instalação e ambiente.');process.exitCode=1;}
