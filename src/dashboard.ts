import {ActionRowBuilder,ButtonBuilder,ButtonStyle} from 'discord.js';
import type {Economy} from './economy.ts';
import {SHOP,RuleError} from './economy.ts';
import {embed} from './views.ts';
export const DASHBOARD='https://nyvox-dashboard.vercel.app/';
export function dashboardPanel(owner:string){
 return {embed:embed('💜 Meu painel Nyvox','Acesse uma cópia dos seus dados neste servidor. O link é entregue apenas a você, sem senha ou token do Discord.'),row:new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('nyvox:dashboard:'+owner).setLabel('Abrir meu painel').setStyle(ButtonStyle.Primary))};
}
export function dashboardOwner(id:string,actor:string){
 if(!/^nyvox:dashboard:\d{17,20}$/.test(id)||id!=='nyvox:dashboard:'+actor)throw new RuleError('Abra seu próprio painel com .dashboard.');
}
export function dashboardUrl(db:Economy,guild:string,user:string,profile?:string,now=Date.now()){
 const p=db.profile(guild,user),xp=db.progress(guild,user);
 const data={v:1,t:Math.floor(now/1000),w:p.balance,b:xp.bank,x:xp.xp,r:db.position(guild,user),n:db.inventory(guild,user).length,d:SHOP.find(x=>x.id===p.badge)?.id??null,p:profile&&/^[a-z0-9][a-z0-9._-]{2,23}$/.test(profile)?profile:null};
 const url=DASHBOARD+'#v1='+Buffer.from(JSON.stringify(data)).toString('base64url');
 if(url.length>500)throw new RuleError('Painel indisponível.');
 return url;
}
