import { RuleError } from './economy.ts';
export const MAX_MINUTES=10080;
export const TIME_HELP='Informe a duração (30m, 2h, 1d ou minutos) ou o horário de encerramento (21:30, Brasília UTC−3).';
export function endTime(value:string,now=Date.now()):number {
  const input=value.trim().toLowerCase();
  const clock=/^(\d{1,2}):(\d{2})$/.exec(input);
  if(clock){
    const h=Number(clock[1]),m=Number(clock[2]);
    if(h>23||m>59)throw new RuleError(TIME_HELP);
    const offset=3*3600000;
    const local=new Date(now-offset);
    let end=Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate(),h,m)+offset;
    if(end<=now)end+=86400000;
    return end;
  }
  const span=/^(\d+)([mhd]?)$/.exec(input);
  if(!span)throw new RuleError(TIME_HELP);
  const minutes=Number(span[1])*(span[2]==='h'?60:span[2]==='d'?1440:1);
  if(!Number.isSafeInteger(minutes)||minutes<1||minutes>MAX_MINUTES)throw new RuleError('Escolha uma duração entre 1 minuto e 7 dias.');
  return now+minutes*60000;
}
