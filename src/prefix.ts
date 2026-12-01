import { RuleError } from './economy.ts';
export const PREFIX='n.';
type Parsed={name:string; targetId?:string; amount?:number; item?:string; play?:string;minutes?:number;prize?:string;code?:string;category?:string;message?:string};
const simple=new Set(['sobre','donos','ping','daily','ranking','loja','inventario','dado','trabalho','semanal']);
function mention(arg:string):string {
  const match=/^<@!?(\d{17,20})>$/.exec(arg);
  if(!match) throw new RuleError('Mencione um membro válido com @usuario.');
  return match[1];
}
export function parsePrefix(content:string):Parsed|null {
  if(!content.toLowerCase().startsWith(PREFIX)) return null;
  const [name,...args]=content.slice(PREFIX.length).trim().toLowerCase().split(/\s+/);
  if(simple.has(name)) {
    if(args.length) throw new RuleError('Use n.'+name+' sem argumentos.');
    return {name};
  }
  switch(name) {
    case 'ajuda':
      if(args.length>1)throw new RuleError('Use n.ajuda [categoria].');
      return args.length?{name,category:args[0]}:{name};
    case 'recado': {
      const message=content.slice(PREFIX.length).trim().replace(/^recado\s*/i,'').trim();
      if(!message||message.length>1500)throw new RuleError('Use n.recado seguido de uma mensagem de até 1500 caracteres.');
      return {name,message};
    }
    case 'saldo': case 'perfil':
      if(args.length>1) throw new RuleError('Use n.'+name+' [@usuario].');
      return args.length?{name,targetId:mention(args[0])}:{name};
    case 'pagar': {
      if(args.length!==2 || !/^\d+$/.test(args[1])) throw new RuleError('Use n.pagar @usuario valor.');
      const amount=Number(args[1]);
      if(!Number.isSafeInteger(amount)||amount<1||amount>1_000_000_000_000) throw new RuleError('Valor inválido.');
      return {name,targetId:mention(args[0]),amount};
    }
    case 'comprar': case 'equipar':
      if(args.length!==1) throw new RuleError('Use n.'+name+' estrela, raio, diamante, lua, galaxia ou coroa.');
      return {name,item:args[0]};
    case 'jokenpo':
      if(args.length!==1 || !['pedra','papel','tesoura'].includes(args[0])) throw new RuleError('Use n.jokenpo pedra, papel ou tesoura.');
      return {name,play:args[0]};
    case 'caraoucoroa':
      if(args.length!==1||!['cara','coroa'].includes(args[0]))throw new RuleError('Use n.caraoucoroa cara ou coroa.');
      return {name,play:args[0]};
    case 'adivinhar':
      if(args.length!==1||!/^([1-5])$/.test(args[0]))throw new RuleError('Use n.adivinhar 1 a 5.');
      return {name,amount:Number(args[0])};
    case 'sorteio': {
      const match=/^n\.sorteio\s+(\d+)\s+(.+)$/i.exec(content.trim());
      if(!match)throw new RuleError('Use n.sorteio minutos prêmio.');
      const minutes=Number(match[1]); const prize=match[2].trim();
      if(!Number.isInteger(minutes)||minutes<1||minutes>10080||!prize||prize.length>100)throw new RuleError('Use 1 a 10080 minutos e prêmio de até 100 caracteres.');
      return {name,minutes,prize};
    }
    case 'participar':case 'sorteios':
      if(args.length!==1||!/^\d{17,20}$/.test(args[0]))throw new RuleError('Informe o código do sorteio.');
      return {name,code:args[0]};
    default: return null;
  }
}
