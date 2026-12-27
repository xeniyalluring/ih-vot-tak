import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
const PORT=Number(process.env.PORT||3000);
const FILE=process.env.DATA_FILE||'./data.json';
const users=JSON.parse(process.env.USER_TOKENS_JSON||'{}');
const admin=process.env.ADMIN_TOKEN||'';
if(!admin || Object.keys(users).length===0) {console.error('Set ADMIN_TOKEN and USER_TOKENS_JSON');process.exit(1)}
let state=fs.existsSync(FILE)?JSON.parse(fs.readFileSync(FILE,'utf8')):{claims:[]};
function persist(){const temp=FILE+'.tmp';fs.writeFileSync(temp,JSON.stringify(state,null,2),{mode:0o600});fs.renameSync(temp,FILE)}
function send(res,status,body){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(body))}
function equal(a,b){const x=Buffer.from(a||''),y=Buffer.from(b||'');return x.length===y.length&&crypto.timingSafeEqual(x,y)}
function identity(req){const token=(req.headers.authorization||'').replace(/^Bearer /,'');return Object.entries(users).find(([,v])=>equal(token,v))?.[0]}
function read(req){return new Promise((resolve,reject)=>{let s='';req.on('data',c=>{s+=c;if(s.length>20000){reject(new Error('too_large'));req.destroy()}});req.on('end',()=>{try{resolve(JSON.parse(s||'{}'))}catch{reject(new Error('bad_json'))}});req.on('error',reject)})}
const server=http.createServer(async(req,res)=>{
 try{
 const url=new URL(req.url,'http://localhost');
 if(req.method==='GET'&&url.pathname==='/health')return send(res,200,{ok:true});
 const user=identity(req);
 if(req.method==='GET'&&url.pathname==='/v1/balance'){
 if(!user)return send(res,401,{error:'unauthorized'});
 const approved=state.claims.filter(c=>c.user===user&&c.status==='approved');
 return send(res,200,{watch:approved.filter(c=>c.type==='WATCH').reduce((s,c)=>s+c.amount,0),write:approved.filter(c=>c.type==='WRITE').reduce((s,c)=>s+c.amount,0),currency:'DEMO_KZT'});
 }
 if(req.method==='POST'&&url.pathname==='/v1/claims'){
 if(!user)return send(res,401,{error:'unauthorized'});
 const b=await read(req);
 if(typeof b.eventId!=='string'||! /^[a-zA-Z0-9_-]{8,80}$/.test(b.eventId)||!['WATCH','WRITE'].includes(b.type)||typeof b.text!=='string'||b.text.trim().length<1||Array.from(b.text).length>5000)return send(res,400,{error:'invalid_claim'});
 // Event ID is globally unique. Replays cannot credit twice, including cross-user attempts.
 if(state.claims.some(c=>c.eventId===b.eventId))return send(res,409,{error:'duplicate_event'});
 const claim={id:crypto.randomUUID(),eventId:b.eventId,user,type:b.type,text:b.text,status:'pending',amount:0,createdAt:new Date().toISOString()};
 state.claims.push(claim);persist();return send(res,202,{id:claim.id,status:claim.status});
 }
 if(req.method==='GET'&&url.pathname.startsWith('/v1/claims/')){
 if(!user)return send(res,401,{error:'unauthorized'});
 const c=state.claims.find(x=>x.id===url.pathname.split('/').pop()&&x.user===user);
 return c?send(res,200,{id:c.id,status:c.status,amount:c.amount}):send(res,404,{error:'not_found'});
 }
 if(req.method==='POST'&&url.pathname.match(/^\/internal\/claims\/[^/]+\/(approve|reject)$/)){
 if(!equal((req.headers.authorization||'').replace(/^Bearer /,''),admin))return send(res,403,{error:'forbidden'});
 const [, , ,id,action]=url.pathname.split('/');
 const c=state.claims.find(x=>x.id===id);
 if(!c)return send(res,404,{error:'not_found'});
 if(c.status!=='pending')return send(res,409,{error:'already_decided'});
 // Manual reviewer must independently verify evidence, rights, originality and completion.
 c.status=action==='approve'?'approved':'rejected';
 c.amount=c.status==='approved'?Array.from(c.text).length:0;
 delete c.text;persist();return send(res,200,{id:c.id,status:c.status,amount:c.amount});
 }
 return send(res,404,{error:'not_found'});
 }catch(e){return send(res,e.message==='bad_json'?400:500,{error:e.message==='bad_json'?'bad_json':'server_error'})}
});
server.listen(PORT,()=>console.log(`IH VOT TAK demo API on ${PORT}`));
