import { endTime, TIME_HELP } from './schedule.ts';
import { RuleError } from './economy.ts';
export const PREFIX='.';
type Parsed={name:string; bioxUsername?:string; targetId?:string; amount?:number; item?:string; play?:string;minutes?:number;time?:string;prize?:string;code?:string;winners?:number;category?:string;message?:string};
const simple=new Set(['criarservidor','inspiraserver','dashboard','desvincular','termo','notificacoes','sobre','donos','ping','daily','ranking','loja','inventario','dado','trabalho','semanal','banco','missoes','conquistas','nivel','quiz','promocoes','painel','historico','convite','memoria']);
function mention(arg:string):string {
  const match=/^<@!?(\d{17,20})>$/.exec(arg);
  if(!match) throw new RuleError('Mencione um membro válido com @usuario.');
  return match[1];
}
export function parsePrefix(content:string):Parsed|null {
  if(!content.toLowerCase().startsWith(PREFIX)) return null;
  const [name,...args]=content.slice(PREFIX.length).trim().toLowerCase().split(/\s+/);
  if(simple.has(name)) {
    if(args.length) throw new RuleError('Use .'+name+' sem argumentos.');
    return {name};
  }
  switch(name) {
    case 'ajuda':
      if(args.length>1)throw new RuleError('Use .ajuda [categoria].');
      return args.length?{name,category:args[0]}:{name};
    case 'depositar':case 'sacar':case 'resposta':case 'jogar':
      if(args.length!==1||!/^\d+$/.test(args[0])||!Number.isSafeInteger(Number(args[0])))throw new RuleError('Informe um número inteiro. Use .ajuda.');
      return {name,amount:Number(args[0])};
    case 'bio': {
      const message=content.slice(PREFIX.length).trim().replace(/^bio\s*/i,'').trim();
      return {name,message};
    }
    case 'velha':case 'desafio':
      if(args.length!==1)throw new RuleError('Mencione quem deseja desafiar.');
      return {name,targetId:mention(args[0])};
    case 'par':
      if(args.length!==2||!args.every(a=>/^[1-8]$/.test(a)))throw new RuleError('Use .par 1 2 (posições de 1 a 8).');
      return {name,amount:Number(args[0]),play:args[1]};
    case 'encerrar':case 'resortear':
      if(!args.length)return {name};
      if(args.length!==1||!/^\d{17,20}$/.test(args[0]))throw new RuleError('Informe o código do sorteio.');
      return {name,code:args[0]};
    case 'alertas':
      if(args.length!==1||!['ativar','desativar'].includes(args[0]))throw new RuleError('Use .alertas ativar ou .alertas desativar.');
      return {name,play:args[0]};
    case 'oferta':{
      const message=content.slice(PREFIX.length).trim().replace(/^oferta\s*/i,'').trim();
      if(!message)throw new RuleError('Use .oferta LINK_OFICIAL descrição.');
      return {name,message};
    }
    case 'say': {
      const message=content.slice(PREFIX.length).trim().replace(/^say\s*/i,'').trim();
      if(!message||message.length>1800)throw new RuleError('Use .say seguido de uma mensagem de até 1800 caracteres.');
      return {name,message};
    }
    case 'recado': {
      const message=content.slice(PREFIX.length).trim().replace(/^recado\s*/i,'').trim();
      if(!message||message.length>1500)throw new RuleError('Use .recado seguido de uma mensagem de até 1500 caracteres.');
      return {name,message};
    }
    case 'vincular':
      if(args.length>1||args.length===1&&!/^[a-z0-9][a-z0-9._-]{2,23}$/.test(args[0]))throw new RuleError('Use .vincular SEU_USERNAME ou .vincular para confirmar.');
      return args.length?{name,bioxUsername:args[0]}:{name};
    case 'biox': case 'saldo': case 'perfil':
      if(args.length>1) throw new RuleError('Use .'+name+' [@usuario].');
      return args.length?{name,targetId:mention(args[0])}:{name};
    case 'pagar': {
      if(args.length!==2 || !/^\d+$/.test(args[1])) throw new RuleError('Use .pagar @usuario valor.');
      const amount=Number(args[1]);
      if(!Number.isSafeInteger(amount)||amount<1||amount>1_000_000_000_000) throw new RuleError('Valor inválido.');
      return {name,targetId:mention(args[0]),amount};
    }
    case 'comprar': case 'equipar':
      if(args.length!==1) throw new RuleError('Use .'+name+' um item de .loja.');
      return {name,item:args[0]};
    case 'jokenpo':
      if(args.length!==1 || !['pedra','papel','tesoura'].includes(args[0])) throw new RuleError('Use .jokenpo pedra, papel ou tesoura.');
      return {name,play:args[0]};
    case 'caraoucoroa':
      if(args.length!==1||!['cara','coroa'].includes(args[0]))throw new RuleError('Use .caraoucoroa cara ou coroa.');
      return {name,play:args[0]};
    case 'adivinhar':
      if(args.length!==1||!/^([1-5])$/.test(args[0]))throw new RuleError('Use .adivinhar 1 a 5.');
      return {name,amount:Number(args[0])};
    case 'sorteio': {
      if(!args.length)return {name};
      const match=/^\.sorteio\s+(\S+)\s+([\s\S]+)$/i.exec(content.trim());
      if(!match)throw new RuleError(TIME_HELP+' Ex.: .sorteio 2h Badge especial.');
      let prize=match[2].trim();const time=match[1].toLowerCase();
      const extra=/^(\d{1,2})v\s+(.+)$/s.exec(prize);const winners=extra?Number(extra[1]):undefined;if(extra)prize=extra[2].trim();
      if(winners!==undefined&&(winners<1||winners>10))throw new RuleError('Escolha de 1 a 10 vencedores.');
      if(!prize||prize.length>100)throw new RuleError('Informe um prêmio de até 100 caracteres.');
      endTime(time);
      if(/^\d+$/.test(time))return {name,minutes:Number(time),prize,...(winners===undefined?{}:{winners})};
      return {name,time,prize,...(winners===undefined?{}:{winners})};
    }
    case 'participar':case 'sorteios':
      if(name==='sorteios'&&!args.length)return {name};
      if(args.length!==1||!/^\d{17,20}$/.test(args[0]))throw new RuleError('Informe o código do sorteio.');
      return {name,code:args[0]};
    default: return null;
  }
}
