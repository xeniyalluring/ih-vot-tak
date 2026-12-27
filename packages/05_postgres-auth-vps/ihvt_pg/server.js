import http from 'node:http';
import {Pool} from 'pg';
import {hashPassword,verifyPassword,newToken,tokenHash,validPassword,validEmail} from './auth.js';
const pool=new Pool({connectionString:process.env.DATABASE_URL,max:10});
const port=Number(process.env.PORT||3000);
const respond=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(data))};
async function body(req){let chunks=[],size=0;for await(const c of req){size+=c.length;if(size>20000)throw Error('payload_too_large');chunks.push(c)}try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw Error('invalid_json')}}
async function current(req){const t=(req.headers.authorization||'').match(/^Bearer ([A-Za-z0-9_-]{30,})$/)?.[1];if(!t)return null;const q=await pool.query('SELECT u.id,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()',[tokenHash(t)]);return q.rows[0]||null}
async function tx(fn){const c=await pool.connect();try{await c.query('BEGIN');const value=await fn(c);await c.query('COMMIT');return value}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
const server=http.createServer(async(req,res)=>{try{
 const p=new URL(req.url,'http://localhost').pathname;
 if(p==='/health'&&req.method==='GET'){await pool.query('SELECT 1');return respond(res,200,{ok:true})}
 if(p==='/v1/auth/register'&&req.method==='POST'){
 const b=await body(req);if(!validEmail(b.email)||!validPassword(b.password))return respond(res,400,{error:'invalid_credentials_format'});
 const email=b.email.trim().toLowerCase();const pass=await hashPassword(b.password);
 try{await pool.query('INSERT INTO users(email,password_hash) VALUES($1,$2)',[email,pass])}catch(e){if(e.code==='23505')return respond(res,409,{error:'email_unavailable'});throw e}
 return respond(res,201,{created:true});}
 if(p==='/v1/auth/login'&&req.method==='POST'){
 const b=await body(req);if(!validEmail(b.email)||typeof b.password!=='string')return respond(res,401,{error:'invalid_login'});
 const q=await pool.query('SELECT id,password_hash FROM users WHERE email=$1',[b.email.trim().toLowerCase()]);if(!q.rowCount||!(await verifyPassword(b.password,q.rows[0].password_hash)))return respond(res,401,{error:'invalid_login'});
 const token=newToken();await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '12 hours')",[q.rows[0].id,tokenHash(token)]);return respond(res,200,{accessToken:token,expiresInSeconds:43200});}
 const u=await current(req);if(!u)return respond(res,401,{error:'unauthorized'});
 if(p==='/v1/auth/logout'&&req.method==='POST'){await pool.query('DELETE FROM sessions WHERE token_hash=$1',[tokenHash(req.headers.authorization.slice(7))]);return respond(res,200,{ok:true})}
 if(p==='/v1/balance'&&req.method==='GET'){const q=await pool.query("SELECT COALESCE(sum(amount) FILTER(WHERE kind='WATCH'),0)::int AS watch,COALESCE(sum(amount) FILTER(WHERE kind='WRITE'),0)::int AS write FROM ledger WHERE user_id=$1",[u.id]);return respond(res,200,{...q.rows[0],currency:'DEMO_KZT'})}
 if(p==='/v1/claims'&&req.method==='POST'){
 const b=await body(req);if(typeof b.eventId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(b.eventId)||!['WATCH','WRITE'].includes(b.kind)||typeof b.text!=='string'||!b.text.trim()||Array.from(b.text).length>5000)return respond(res,400,{error:'invalid_claim'});
 try{const q=await pool.query('INSERT INTO claims(event_id,user_id,kind,content) VALUES($1,$2,$3,$4) RETURNING id,status',[b.eventId,u.id,b.kind,b.text]);return respond(res,202,q.rows[0])}catch(e){if(e.code==='23505')return respond(res,409,{error:'duplicate_event'});throw e}}
 const match=p.match(/^\/v1\/claims\/([0-9a-f-]{36})$/);
 if(match&&req.method==='GET'){const q=await pool.query('SELECT id,status,amount FROM claims WHERE id=$1 AND user_id=$2',[match[1],u.id]);return respond(res,q.rowCount?200:404,q.rows[0]||{error:'not_found'})}
 const review=p.match(/^\/internal\/claims\/([0-9a-f-]{36})\/(approve|reject)$/);
 if(review&&req.method==='POST'){
 if(u.role!=='reviewer')return respond(res,403,{error:'forbidden'});
 const result=await tx(async c=>{const q=await c.query('SELECT * FROM claims WHERE id=$1 FOR UPDATE',[review[1]]);if(!q.rowCount)return {status:404,error:'not_found'};const claim=q.rows[0];if(claim.status!=='pending')return {status:409,error:'already_decided'};
 // Approval must follow independent manual evidence verification outside this API.
 const approved=review[2]==='approve';const amount=approved?Array.from(claim.content).length:0;
 await c.query('UPDATE claims SET status=$2,amount=$3,content=NULL,decided_at=now() WHERE id=$1',[claim.id,approved?'approved':'rejected',amount]);
 if(approved)await c.query('INSERT INTO ledger(claim_id,user_id,kind,amount) VALUES($1,$2,$3,$4)',[claim.id,claim.user_id,claim.kind,amount]);
 return {status:200,id:claim.id,amount,decision:approved?'approved':'rejected'};});return respond(res,result.status,result)}
 return respond(res,404,{error:'not_found'});
 }catch(e){console.error('Request failed',e.code||e.message);return respond(res,e.message==='invalid_json'?400:e.message==='payload_too_large'?413:500,{error:'request_failed'})}});
server.listen(port,'127.0.0.1',()=>console.log(`IHVT API on 127.0.0.1:${port}`));
