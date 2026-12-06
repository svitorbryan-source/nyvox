const CLIENT_ID='1577423127619829912';
const DISCORD_TOKEN_URL='https://discord.com/api/v10/oauth2/token';
let active=0;
let attempts=[];
function send(res,status,body){res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');return res.status(status).json(body);}
module.exports=async function handler(req,res){
 if(req.method==='GET')return send(res,200,{ok:true});
 if(req.method!=='POST'){res.setHeader('Allow','GET, POST');return send(res,405,{error:'METHOD'});}
 const secret=process.env.NYVOX_ACTIVITY_CLIENT_SECRET?.trim();
 if(!secret)return send(res,503,{error:'AUTH_NOT_CONFIGURED'});
 if(!String(req.headers['content-type']||'').toLowerCase().startsWith('application/json'))return send(res,415,{error:'CONTENT_TYPE'});
 if(Number(req.headers['content-length']||0)>2048)return send(res,413,{error:'TOO_LARGE'});
 let data=req.body;
 if(typeof data==='string'){if(data.length>2048)return send(res,413,{error:'TOO_LARGE'});try{data=JSON.parse(data);}catch{return send(res,400,{error:'INVALID'});}}
 if(!data||typeof data!=='object'||data.client_id!==CLIENT_ID||typeof data.code!=='string'||!data.code||data.code.length>512||Object.keys(data).some(k=>!['client_id','code'].includes(k)))return send(res,400,{error:'INVALID'});
 const now=Date.now();attempts=attempts.filter(t=>t>now-60000);
 if(active>=6||attempts.length>=60)return send(res,429,{error:'RATE_LIMIT'});
 active++;attempts.push(now);
 try{
  const response=await fetch(DISCORD_TOKEN_URL,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:CLIENT_ID,client_secret:secret,grant_type:'authorization_code',code:data.code}),signal:AbortSignal.timeout(8000),redirect:'error'});
  if(!response.ok)return send(res,response.status===429?429:400,{error:'DISCORD_OAUTH_'+response.status});
  const token=await response.json();
  if(typeof token.access_token!=='string'||!token.access_token||token.scope!=='identify')return send(res,400,{error:'SCOPE'});
  return send(res,200,{access_token:token.access_token,scope:'identify'});
 }catch{return send(res,502,{error:'DISCORD_UNAVAILABLE'});}
 finally{active--;}
};
