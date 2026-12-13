import {Client,Events} from 'discord.js';

type ReadyCallback=(client:Client<true>)=>void;
const callbacks=new WeakMap<Client,Set<ReadyCallback>>();
const hooked=new WeakSet<Client>();

export function onClientReady(client:Client,callback:ReadyCallback):void{
  if(client.isReady()){
    callback(client);
    return;
  }
  let pending=callbacks.get(client);
  if(!pending){
    pending=new Set<ReadyCallback>();
    callbacks.set(client,pending);
  }
  pending.add(callback);
  if(hooked.has(client))return;
  hooked.add(client);
  client.once(Events.ClientReady,readyClient=>{
    const registered=callbacks.get(client);
    callbacks.delete(client);
    hooked.delete(client);
    for(const fn of registered??[])fn(readyClient);
  });
}
