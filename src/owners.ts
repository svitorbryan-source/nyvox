import { RuleError } from './economy.ts';

export const TEAM = [
  { name:'Hz', role:'Fundador', key:'NYVOX_OWNER_HZ_ID' },
  { name:'JK', role:'Subdono', key:'NYVOX_OWNER_JK_ID' },
  { name:'K4', role:'Subdono', key:'NYVOX_OWNER_K4_ID' },
] as const;
type Env=Record<string,string|undefined>;

// Fixed project defaults; explicit hosting environment values can override or disable access.
function configuredEnv(): Env {
  return {
    NYVOX_OWNER_HZ_ID:'1339727259300397178',
    NYVOX_OWNER_JK_ID:'1470421990744784978',
    NYVOX_OWNER_K4_ID:'808786374294896691',
    DISCORD_GUILD_ID:'1576487031931015321',
    ...process.env,
  };
}
export function ownerFor(userId:string,env:Env=configuredEnv()) {
  if(!/^\d{17,20}$/.test(userId))return undefined;
  const matches=TEAM.filter(member=>env[member.key]?.trim()===userId);
  return matches.length===1?matches[0]:undefined;
}
export function requireNyvoxOwner(userId:string,env:Env=configuredEnv()) {
  const owner=ownerFor(userId,env);
  if(!owner)throw new RuleError('Este comando é exclusivo dos donos do Nyvox.');
  return owner;
}

export function authorizeNotice(userId:string,guildId:string,message:string,env:Env=configuredEnv()) {
  const owner=ownerFor(userId,env);
  if(!owner)throw new RuleError('Este comando é exclusivo dos donos do Nyvox.');
  const home=env.DISCORD_GUILD_ID?.trim();
  if(!home||guildId!==home)throw new RuleError('Recados só podem ser publicados no servidor oficial configurado.');
  const body=message.trim();
  if(!body||body.length>1500)throw new RuleError('Escreva um recado de 1 a 1500 caracteres.');
  return {owner,body};
}

export function authorizeGiveaway(userId:string,env:Env=configuredEnv()) {
  const owner=ownerFor(userId,env);
  if(!owner)throw new RuleError('Somente os donos do Nyvox podem criar sorteios.');
  return owner;
}

export function authorizeSay(userId:string,message:string,env:Env=configuredEnv()){
  if(!ownerFor(userId,env))throw new RuleError('Comando exclusivo dos donos do Nyvox.');
  const body=message.trim();
  if(!body||body.length>1800)throw new RuleError('Use .say seguido de uma mensagem de até 1800 caracteres.');
  return body;
}

export function authorizePanelPublication(userId:string,canManageGuild:boolean,isGuildOwner=false,env:Env=configuredEnv()){
 const owner=ownerFor(userId,env);
 if(!owner&&!isGuildOwner)throw new RuleError('Comando exclusivo dos donos do Nyvox ou do proprietário deste servidor.');
 if(!canManageGuild&&!isGuildOwner)throw new RuleError('Gerenciar servidor é necessário para publicar este painel.');
 return owner??{name:'Proprietário do servidor',role:'Proprietário',key:'GUILD_OWNER'};
}

export function teamUserIds(env:Env=configuredEnv()){
 return TEAM.flatMap(t=>{const id=env[t.key]?.trim();return id&&/^\d{17,20}$/.test(id)&&ownerFor(id,env)?.key===t.key?[id]:[];});
}
