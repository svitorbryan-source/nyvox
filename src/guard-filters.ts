// Bounded in-memory rate tracking, no message bodies or credentials stored.
const windowMs=5000,threshold=6,limit=2000;
export class SpamWindow{
 private data=new Map<string,number[]>();
 hit(key:string,now=Date.now()){
  const recent=(this.data.get(key)??[]).filter(t=>t<=now&&now-t<windowMs);
  recent.push(now);
  if(this.data.size>=limit&&!this.data.has(key))this.prune(now);
  if(this.data.size>=limit&&!this.data.has(key))return false;
  // Retain at most threshold timestamps. Every further message in a burst is filtered.
  this.data.set(key,recent.slice(-threshold));
  return recent.length>=threshold;
 }
 prune(now=Date.now()){for(const [key,ts] of this.data)if(!ts.some(t=>t<=now&&now-t<windowMs))this.data.delete(key);}
}
// Explicit URLs, www, and common bare domain suffixes. No network lookups or redirects.
const linkPattern=/(?:https?:\/\/|www\.)[^\s<>"`]+|(?<![@\w.-])(?:[a-z0-9](?:[a-z0-9-]{0,62})\.)+(?:com|net|org|io|gg|me|app|dev|xyz|link|site|online|br|co|info|biz|top|ru|uk|edu|gov)(?=[:/\s<>()\[\]{}!?;,."'`]|$)(?:\/[^\s<>"`]*)?/gi;
const official=new Set(['discord.com','www.discord.com','cdn.discordapp.com','media.discordapp.net','support.discord.com','status.discord.com']);
export function hasExternalLink(content:string){
 for(const match of content.matchAll(linkPattern)){
  const raw=match[0].replace(/[),.?!;\]}]+$/g,'');
  try{
   const url=new URL(/^https?:\/\//i.test(raw)?raw:'https://'+raw);
   const host=url.hostname.toLowerCase().replace(/\.$/,'');
   if(!official.has(host)||url.username||url.password||url.port||(/^\/invite(?:\/|$)/i.test(url.pathname)))return true;
  }catch{return true;}
 }
 return false;
}
