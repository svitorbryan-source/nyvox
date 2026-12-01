import {randomInt} from 'node:crypto';
import {RuleError} from './economy.ts';
const TTL=600000;
type Quiz={q:string;options:string[];answer:number};
const QUESTIONS:Quiz[]=[
 {q:'Qual é o maior planeta do Sistema Solar?',options:['Terra','Júpiter','Marte'],answer:2},
 {q:'Quantos lados tem um hexágono?',options:['5','6','8'],answer:2},
 {q:'Qual é a capital do Brasil?',options:['Brasília','São Paulo','Rio de Janeiro'],answer:1},
 {q:'Qual é o símbolo químico da água?',options:['CO₂','O₂','H₂O'],answer:3},
 {q:'Qual oceano banha o litoral brasileiro?',options:['Índico','Pacífico','Atlântico'],answer:3},
 {q:'Quanto é 12 × 8?',options:['84','96','108'],answer:2},
];
type Session<T>={until:number;data:T};
type Board={a:string;b:string;turn:string;cells:string[]};
class Sessions<T>{
 private map=new Map<string,Session<T>>();
 get(key:string){const s=this.map.get(key);if(!s||s.until<=Date.now()){this.map.delete(key);return undefined;}return s.data;}
 set(key:string,data:T){for(const [k,v] of this.map)if(v.until<=Date.now())this.map.delete(k);if(this.map.size>=500&&!this.map.has(key))throw new RuleError('Muitos jogos ativos. Tente novamente.');this.map.set(key,{until:Date.now()+TTL,data});}
 delete(key:string){this.map.delete(key);}
}
const quizzes=new Sessions<Quiz>(),boards=new Sessions<Board>(),memories=new Sessions<{cards:string[];matched:number[]}>();
const key=(g:string,u:string)=>g+':'+u;
export function quiz(g:string,u:string){const k=key(g,u);const q=quizzes.get(k)??QUESTIONS[randomInt(QUESTIONS.length)];quizzes.set(k,q);return q.q+'\n'+q.options.map((x,i)=>(i+1)+'. '+x).join('\n')+'\nUse .resposta 1, 2 ou 3.';}
export function answer(g:string,u:string,n:number){const k=key(g,u),q=quizzes.get(k);if(!q)throw new RuleError('Inicie com .quiz.');if(!Number.isInteger(n)||n<1||n>3)throw new RuleError('Escolha 1, 2 ou 3.');quizzes.delete(k);return n===q.answer?'✅ Resposta correta!':'Resposta correta: '+q.options[q.answer-1];}
function render(b:Board){return b.cells.map((x,i)=>x||String(i+1)+'️⃣').reduce<string[]>((a,x,i)=>{const j=Math.floor(i/3);a[j]=(a[j]??'')+x+' ';return a;},[]).join('\n');}
export function challenge(g:string,a:string,b:string){if(a===b)throw new RuleError('Escolha outra pessoa.');if(boards.get(key(g,a))||boards.get(key(g,b)))throw new RuleError('Um dos jogadores já tem uma partida ativa.');const data={a,b,turn:b,cells:Array<string>(9).fill('')};boards.set(key(g,a),data);try{boards.set(key(g,b),data);}catch(e){boards.delete(key(g,a));throw e;}return '<@'+b+'>, aceite jogando com .jogar 1 a 9.\n'+render(data);}
export function move(g:string,u:string,n:number){const b=boards.get(key(g,u));if(!b)throw new RuleError('Inicie uma partida com .velha @membro.');if(b.turn!==u)throw new RuleError('Aguarde sua vez.');if(!Number.isInteger(n)||n<1||n>9||b.cells[n-1])throw new RuleError('Escolha uma posição livre de 1 a 9.');b.cells[n-1]=u===b.a?'❌':'⭕';const won=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]].some(([a,c,d])=>b.cells[a]&&b.cells[a]===b.cells[c]&&b.cells[c]===b.cells[d]);if(won||b.cells.every(Boolean)){boards.delete(key(g,b.a));boards.delete(key(g,b.b));return render(b)+'\n'+(won?'🏆 Vencedor: <@'+u+'>':'Empate!');}b.turn=u===b.a?b.b:b.a;boards.set(key(g,b.a),b);boards.set(key(g,b.b),b);return render(b)+'\nVez de <@'+b.turn+'>. Use .jogar número.';}
function memoryBoard(s:{cards:string[];matched:number[]}){return s.cards.map((x,i)=>s.matched.includes(i)?x:String(i+1)+'️⃣').join(' ');}
export function memory(g:string,u:string){const k=key(g,u);let s=memories.get(k);if(!s){const cards=['🌙','⭐','💎','⚡','🌙','⭐','💎','⚡'];for(let i=cards.length-1;i>0;i--){const j=randomInt(i+1);[cards[i],cards[j]]=[cards[j],cards[i]];}s={cards,matched:[]};memories.set(k,s);}return memoryBoard(s)+'\nEncontre os pares com .par 1 2.';}
export function pair(g:string,u:string,a:number,b:number){const k=key(g,u),s=memories.get(k);if(!s)throw new RuleError('Inicie com .memoria.');if(!Number.isInteger(a)||!Number.isInteger(b)||a<1||b<1||a>8||b>8||a===b||s.matched.includes(a-1)||s.matched.includes(b-1))throw new RuleError('Escolha duas posições diferentes ainda ocultas.');const same=s.cards[a-1]===s.cards[b-1];if(same)s.matched.push(a-1,b-1);const reveal=s.cards[a-1]+' · '+s.cards[b-1];if(s.matched.length===8){memories.delete(k);return '🏆 Você encontrou todos os pares!';}memories.set(k,s);return reveal+' — '+(same?'Par encontrado!':'Não formam um par.')+'\n'+memoryBoard(s);}
