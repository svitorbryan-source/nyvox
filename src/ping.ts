export function pingText(gatewayMs:number){
 return Number.isFinite(gatewayMs)&&gatewayMs>=0?'🏓 Pong! **'+Math.round(gatewayMs)+'ms**':'🏓 Pong! **Latência indisponível**';
}
