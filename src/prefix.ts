import { RuleError } from './economy.ts';
export const PREFIX='n.';
type Parsed={name:string; targetId?:string; amount?:number; item?:string; play?:string};
const simple=new Set(['ajuda','ping','daily','ranking','loja','inventario','dado']);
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
      if(args.length!==1) throw new RuleError('Use n.'+name+' estrela, raio ou diamante.');
      return {name,item:args[0]};
    case 'jokenpo':
      if(args.length!==1 || !['pedra','papel','tesoura'].includes(args[0])) throw new RuleError('Use n.jokenpo pedra, papel ou tesoura.');
      return {name,play:args[0]};
    default: return null;
  }
}
