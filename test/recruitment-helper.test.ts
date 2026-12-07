import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PermissionsBitField,PermissionFlagsBits as P} from 'discord.js';
import type {Guild,GuildMember,Role} from 'discord.js';
import {findHelperRole,grantRecruitmentHelper} from '../src/server-panels.ts';
const guildId='100000000000000001',owner='100000000000000002',reviewerId='100000000000000003',candidateId='100000000000000004',botId='100000000000000005',roleId='100000000000000006';
function role(id:string,name:string,position:number,bits=0n,managed=false){return {id,name,position,managed,editable:true,permissions:new PermissionsBitField(bits),comparePositionTo:(other:{position:number})=>position-other.position} as unknown as Role;}
function scenario({bits=P.ManageGuild|P.ManageRoles,helperBits=0n,helperPosition=3,candidatePosition=1,botPosition=20,existing=false,fail=false,missing=false,duplicate=false,managed=false}={}){
 let adds=0;
 const helper=role(roleId,'Helper',helperPosition,helperBits,managed),guild={id:guildId,ownerId:owner} as Guild;
 const member=(id:string,position:number,perms:bigint)=>({id,guild,user:{bot:false},permissions:new PermissionsBitField(perms),manageable:true,roles:{highest:role(id,'highest',position),cache:new Map<string,Role>(),add:async(r:Role)=>{assert.equal(r.id,roleId);adds++;if(fail)throw Error('Discord denied');}}}) as unknown as GuildMember;
 const reviewer=member(reviewerId,10,bits),candidate=member(candidateId,candidatePosition,0n),me=member(botId,botPosition,P.ManageRoles);
 if(existing)candidate.roles.cache.set(roleId,helper);
 Object.assign(guild,{members:{fetch:async()=>{if(missing)throw Error('Unknown member');return candidate;},fetchMe:async()=>me},roles:{fetch:async()=>new Map([[roleId,helper],...(duplicate?[['duplicate',role('duplicate','helper',2)] as [string,Role]]:[])])}});
 return {guild,reviewer,helper,adds:()=>adds};
}
test('aprovação atribui somente Helper e é idempotente se o candidato já possui o cargo',async()=>{
 for(const existing of [false,true]){const s=scenario({existing});assert.equal((await grantRecruitmentHelper(s.guild,s.reviewer,candidateId,'application')).id,roleId);assert.equal(s.adds(),existing?0:1);}
});
test('aprovação não concede cargos elevados, duplicados, gerenciados ou acima da hierarquia',async()=>{
 for(const options of [{bits:P.ManageGuild},{helperBits:P.Administrator},{helperBits:P.ManageRoles},{duplicate:true},{managed:true},{helperPosition:11},{botPosition:2},{candidatePosition:11},{missing:true}]){
  const s=scenario(options);await assert.rejects(()=>grantRecruitmentHelper(s.guild,s.reviewer,candidateId,'application'));assert.equal(s.adds(),0);
 }
 assert.throws(()=>findHelperRole([]));assert.throws(()=>findHelperRole([role(roleId,'Moderator',3)]));
});
test('falha de entrega não é tratada como aprovação bem-sucedida',async()=>{
 const s=scenario({fail:true});await assert.rejects(()=>grantRecruitmentHelper(s.guild,s.reviewer,candidateId,'application'),/continua pendente/);
});
