import { RuleError } from './economy.ts';

export const TEAM = [
  { name:'Hz', role:'Fundador', key:'NYVOX_OWNER_HZ_ID' },
  { name:'JK', role:'Subdono', key:'NYVOX_OWNER_JK_ID' },
  { name:'K4', role:'Subdono', key:'NYVOX_OWNER_K4_ID' },
] as const;
type Env=Record<string,string|undefined>;
export function ownerFor(userId:string,env:Env=process.env) {
  if(!/^\d{17,20}$/.test(userId))return undefined;
  const matches=TEAM.filter(member=>env[member.key]?.trim()===userId);
  return matches.length===1?matches[0]:undefined;
}
export function authorizeNotice(userId:string,guildId:string,message:string,env:Env=process.env) {
  const owner=ownerFor(userId,env);
  if(!owner)throw new RuleError('Este comando é exclusivo dos donos do Nyvox.');
  const home=env.DISCORD_GUILD_ID?.trim();
  if(!home||guildId!==home)throw new RuleError('Recados só podem ser publicados no servidor oficial configurado.');
  const body=message.trim();
  if(!body||body.length>1500)throw new RuleError('Escreva um recado de 1 a 1500 caracteres.');
  return {owner,body};
}
