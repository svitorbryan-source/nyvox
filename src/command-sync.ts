import {REST,Routes} from 'discord.js';
import type {RESTPostAPIApplicationCommandsJSONBody} from 'discord.js';
type Entry={type:number;name:string;description:string;handler?:number;name_localizations?:unknown;description_localizations?:unknown;integration_types?:unknown;contexts?:unknown;default_member_permissions?:unknown;nsfw?:unknown};
export function preserveActivityEntry(body:readonly RESTPostAPIApplicationCommandsJSONBody[],existing:unknown){
 if(!Array.isArray(existing))throw Error('Lista de comandos inválida.');
 const entry=existing.find((c):c is Entry=>c&&c.type===4&&typeof c.name==='string'&&typeof c.description==='string');
 if(!entry||body.some(c=>c.type===4))return [...body];
 const clean:Record<string,unknown>={type:4,name:entry.name,description:entry.description,handler:entry.handler??2};
 for(const key of ['name_localizations','description_localizations','integration_types','contexts','default_member_permissions','nsfw'] as const){if(entry[key]!==undefined)clean[key]=entry[key];}
 return [...body,clean as unknown as RESTPostAPIApplicationCommandsJSONBody];
}
export async function syncGlobalCommands(rest:REST,app:string,body:RESTPostAPIApplicationCommandsJSONBody[]){
 const route=Routes.applicationCommands(app);
 const existing=await rest.get(route);
 await rest.put(route,{body:preserveActivityEntry(body,existing)});
}
export function commandErrorCode(error:unknown){
 const x=error&&typeof error==='object'?error as {code?:unknown;status?:unknown}:{};
 const code=typeof x.code==='number'?x.code:typeof x.code==='string'&&/^[A-Z0-9_]{1,40}$/.test(x.code)?x.code:'desconhecido';
 return 'código '+code+(typeof x.status==='number'?' / HTTP '+x.status:'');
}
