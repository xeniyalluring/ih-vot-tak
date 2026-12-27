import {seal,unseal} from './mfa-crypto.js';
import {clientIp} from './ip-utils.js';
import http from 'node:http';
import crypto from 'node:crypto';
import {Pool} from 'pg';
import {hashPassword,verifyPassword,newToken,tokenHash,validPassword,validEmail,matchTotp} from './auth.js';
import nodemailer from 'nodemailer';
const pool=new Pool({connectionString:process.env.DATABASE_URL,max:10});
const port=Number(process.env.PORT||3000);
const smtp=process.env.SMTP_HOST?nodemailer.createTransport({host:process.env.SMTP_HOST,port:Number(process.env.SMTP_PORT||587),secure:process.env.SMTP_PORT==='465',auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASSWORD}}):null;
async function mail(email,purpose,token){if(!smtp||!process.env.PUBLIC_ORIGIN||!process.env.MAIL_FROM)throw Error('mail_not_configured');
 const url=new URL(purpose==='verify'?'/verify-email':'/reset-password',process.env.PUBLIC_ORIGIN);url.searchParams.set('token',token);
 await smtp.sendMail({from:process.env.MAIL_FROM,to:email,subject:purpose==='verify'?'IH VOT TAK: подтверждение email':'IH VOT TAK: сброс пароля',text:'Откройте ссылку: '+url.toString()});}
async function createMailToken(userId,purpose){const token=newToken();await pool.query("DELETE FROM auth_tokens WHERE user_id=$1 AND purpose=$2",[userId,purpose]);await pool.query("INSERT INTO auth_tokens(token_hash,user_id,purpose,expires_at) VALUES($1,$2,$3,now()+interval '30 minutes')",[tokenHash(token),userId,purpose]);return token}
async function consumeMailToken(token,purpose,fn){if(typeof token!=='string'||!/^[A-Za-z0-9_-]{40,}$/.test(token))return false;
 return tx(async c=>{const q=await c.query('DELETE FROM auth_tokens WHERE token_hash=$1 AND purpose=$2 AND expires_at>now() RETURNING user_id',[tokenHash(token),purpose]);if(!q.rowCount)return false;await fn(c,q.rows[0].user_id);return true})}

const respond=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(data))};
async function body(req){let chunks=[],size=0;for await(const c of req){size+=c.length;if(size>20000)throw Error('payload_too_large');chunks.push(c)}try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw Error('invalid_json')}}
async function locked(email){const q=await pool.query('SELECT locked_until>now() AS locked FROM auth_limits WHERE email=$1',[email]);return q.rows[0]?.locked===true}
async function failLogin(email){await pool.query("INSERT INTO auth_limits(email,failures,locked_until) VALUES($1,1,NULL) ON CONFLICT(email) DO UPDATE SET failures=CASE WHEN auth_limits.updated_at<now()-interval '30 minutes' THEN 1 ELSE auth_limits.failures+1 END,locked_until=CASE WHEN (CASE WHEN auth_limits.updated_at<now()-interval '30 minutes' THEN 1 ELSE auth_limits.failures+1 END)>=5 THEN now()+interval '15 minutes' ELSE NULL END,updated_at=now()",[email])}
async function clearFailures(email){await pool.query('DELETE FROM auth_limits WHERE email=$1',[email])}
async function current(req){const t=(req.headers.authorization||'').match(/^Bearer ([A-Za-z0-9_-]{30,})$/)?.[1];if(!t)return null;const q=await pool.query('SELECT u.id,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()',[tokenHash(t)]);return q.rows[0]||null}
async function tx(fn){const c=await pool.connect();try{await c.query('BEGIN');const value=await fn(c);await c.query('COMMIT');return value}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
async function throttle(key,limit){const q=await pool.query(`INSERT INTO request_limits(key,count,window_start) VALUES($1,1,now()) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN request_limits.window_start<now()-interval '10 minutes' THEN 1 ELSE request_limits.count+1 END,window_start=CASE WHEN request_limits.window_start<now()-interval '10 minutes' THEN now() ELSE request_limits.window_start END RETURNING count`,[key]);return q.rows[0].count>limit}
function rateKeys(req){const ip=clientIp(req.socket.remoteAddress,req.headers['x-ihvt-client-ip']);const agent=String(req.headers['user-agent']||'').slice(0,256);return [tokenHash('ip:'+ip),tokenHash('device-heuristic:'+ip+':'+agent)]}
const server=http.createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname;
 if(req.method==='POST' && (path.startsWith('/v1/auth/')||path.startsWith('/v1/mfa/'))){const [ip,device]=rateKeys(req);if(await throttle(ip,60)||await throttle(device,30))return respond(res,429,{error:'rate_limited'})}

 const p=new URL(req.url,'http://localhost').pathname;
 if(p==='/health'&&req.method==='GET'){await pool.query('SELECT 1');return respond(res,200,{ok:true})}
 if(p==='/v1/auth/register'&&req.method==='POST'){
 const b=await body(req);if(!validEmail(b.email)||!validPassword(b.password))return respond(res,400,{error:'invalid_credentials_format'});
 const email=b.email.trim().toLowerCase();const pass=await hashPassword(b.password);
 try{const q=await pool.query('INSERT INTO users(email,password_hash) VALUES($1,$2) RETURNING id',[email,pass]);const t=await createMailToken(q.rows[0].id,'verify');await mail(email,'verify',t)}catch(e){if(e.code==='23505')return respond(res,409,{error:'email_unavailable'});throw e}
 return respond(res,201,{created:true});}
 if(p==='/v1/auth/login'&&req.method==='POST'){
 const b=await body(req);if(!validEmail(b.email)||typeof b.password!=='string')return respond(res,401,{error:'invalid_login'});
 const email=b.email.trim().toLowerCase();if(await locked(email))return respond(res,429,{error:'try_later'});
 const q=await pool.query('SELECT id,password_hash,email_verified,role,mfa_secret,mfa_last_step FROM users WHERE email=$1',[email]);
 if(!q.rowCount||!(await verifyPassword(b.password,q.rows[0].password_hash))){await failLogin(email);return respond(res,401,{error:'invalid_login'})}
 if(!q.rows[0].email_verified)return respond(res,403,{error:'email_not_verified'});
 if(q.rows[0].role==='reviewer'){
 const record=q.rows[0];if(!record.mfa_secret)return respond(res,403,{error:'mfa_not_enrolled'});
 const step=matchTotp(unseal(record.mfa_secret),b.mfaCode,Number(record.mfa_last_step));
 if(step===null){
   if(typeof b.recoveryCode!=='string'||!/^([A-Za-z0-9_-]{20,100})$/.test(b.recoveryCode)){await failLogin(email);return respond(res,401,{error:'invalid_login'})}
   const used=await pool.query('UPDATE reviewer_recovery_codes SET used_at=now() WHERE user_id=$1 AND code_hash=$2 AND used_at IS NULL RETURNING code_hash',[record.id,tokenHash(b.recoveryCode)]);
   if(!used.rowCount){await failLogin(email);return respond(res,401,{error:'invalid_login'})}
   await pool.query('DELETE FROM sessions WHERE user_id=$1',[record.id]);
   await pool.query("INSERT INTO security_audit(user_id,action) VALUES($1,'reviewer_recovery_login')",[record.id]);
 }else{
   const updated=await pool.query('UPDATE users SET mfa_last_step=$1 WHERE id=$2 AND mfa_last_step<$1',[step,record.id]);
   if(!updated.rowCount){await failLogin(email);return respond(res,401,{error:'invalid_login'})}
 }
 }
 await clearFailures(email);const token=newToken();await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '12 hours')",[q.rows[0].id,tokenHash(token)]);return respond(res,200,{accessToken:token,expiresInSeconds:43200});}
 if(p==='/v1/auth/verify-email'&&req.method==='POST'){
 const b=await body(req);const ok=await consumeMailToken(b.token,'verify',async(c,id)=>{await c.query('UPDATE users SET email_verified=true WHERE id=$1',[id])});return respond(res,ok?200:400,{ok});}
 if(p==='/v1/auth/forgot-password'&&req.method==='POST'){
 const b=await body(req);if(validEmail(b.email)){
 const q=await pool.query('SELECT id,email FROM users WHERE email=$1',[b.email.trim().toLowerCase()]);
 if(q.rowCount){const token=await createMailToken(q.rows[0].id,'reset');await mail(q.rows[0].email,'reset',token)}
 }
 return respond(res,202,{message:'Если аккаунт существует, инструкция отправлена'});}
 if(p==='/v1/auth/reset-password'&&req.method==='POST'){
 const b=await body(req);if(!validPassword(b.password))return respond(res,400,{error:'invalid_password'});
 const pass=await hashPassword(b.password);
 const ok=await consumeMailToken(b.token,'reset',async(c,id)=>{await c.query('UPDATE users SET password_hash=$1 WHERE id=$2',[pass,id]);await c.query('DELETE FROM sessions WHERE user_id=$1',[id])});
 return respond(res,ok?200:400,{ok});}
 const u=await current(req);if(!u)return respond(res,401,{error:'unauthorized'});
 if(p==='/v1/mfa/reissue/start'&&req.method==='POST'){
 if(u.role!=='reviewer')return respond(res,403,{error:'forbidden'});
 const b=await body(req);const q=await pool.query('SELECT password_hash,mfa_secret,mfa_last_step FROM users WHERE id=$1',[u.id]);const row=q.rows[0];
 if(typeof b.password!=='string'||!(await verifyPassword(b.password,row.password_hash)))return respond(res,403,{error:'reauth_required'});
 const step=matchTotp(unseal(row.mfa_secret),b.mfaCode,Number(row.mfa_last_step));let recovered=false;
 if(step===null){if(typeof b.recoveryCode!=='string')return respond(res,403,{error:'second_factor_required'});
 const used=await pool.query('UPDATE reviewer_recovery_codes SET used_at=now() WHERE user_id=$1 AND code_hash=$2 AND used_at IS NULL RETURNING code_hash',[u.id,tokenHash(b.recoveryCode)]);
 if(!used.rowCount)return respond(res,403,{error:'second_factor_required'});recovered=true;
 }else{const changed=await pool.query('UPDATE users SET mfa_last_step=$1 WHERE id=$2 AND mfa_last_step<$1',[step,u.id]);if(!changed.rowCount)return respond(res,403,{error:'second_factor_required'})}
 const secret=crypto.randomBytes(20).toString('hex');await pool.query("INSERT INTO mfa_reissues(user_id,secret,expires_at) VALUES($1,$2,now()+interval '5 minutes') ON CONFLICT(user_id) DO UPDATE SET secret=excluded.secret,expires_at=excluded.expires_at",[u.id,seal(secret)]);
 await pool.query('INSERT INTO security_audit(user_id,action) VALUES($1,$2)',[u.id,recovered?'mfa_reissue_recovery_start':'mfa_reissue_start']);return respond(res,200,{secret,expiresInSeconds:300});
 }
 if(p==='/v1/mfa/reissue/confirm'&&req.method==='POST'){
 if(u.role!=='reviewer')return respond(res,403,{error:'forbidden'});
 const b=await body(req);const q=await pool.query('SELECT secret FROM mfa_reissues WHERE user_id=$1 AND expires_at>now()',[u.id]);if(!q.rowCount)return respond(res,400,{error:'expired'});
 const step=matchTotp(unseal(q.rows[0].secret),b.code,-1);if(step===null)return respond(res,403,{error:'invalid_code'});
 await tx(async c=>{await c.query('UPDATE users SET mfa_secret=$2,mfa_last_step=$3 WHERE id=$1',[u.id,q.rows[0].secret,step]);await c.query('DELETE FROM mfa_reissues WHERE user_id=$1',[u.id]);await c.query('DELETE FROM sessions WHERE user_id=$1',[u.id]);await c.query('DELETE FROM reviewer_recovery_codes WHERE user_id=$1',[u.id]);await c.query("INSERT INTO security_audit(user_id,action) VALUES($1,'mfa_reissued')",[u.id])});return respond(res,200,{ok:true,reloginRequired:true});
 }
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
