import crypto from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(crypto.scrypt);
export async function hashPassword(p){const salt=crypto.randomBytes(16).toString('hex');const h=await scrypt(p,salt,64);return salt+':'+h.toString('hex')}
export async function verifyPassword(p,stored){try{const [salt,hex]=stored.split(':');const h=await scrypt(p,salt,64);const b=Buffer.from(hex,'hex');return h.length===b.length&&crypto.timingSafeEqual(h,b)}catch{return false}}
export function newToken(){return crypto.randomBytes(32).toString('base64url')}
export function tokenHash(t){return crypto.createHash('sha256').update(t).digest('hex')}
export function validPassword(p){return typeof p==='string'&&p.length>=12&&p.length<=128}
export function validEmail(e){return typeof e==='string'&&e.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)}

export function totpStep(secret,step=Math.floor(Date.now()/30000)){
 const key=Buffer.from(secret,'hex');const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(step));const h=crypto.createHmac('sha1',key).update(counter).digest();const off=h[h.length-1]&15;return String((h.readUInt32BE(off)&0x7fffffff)%1000000).padStart(6,'0');
}
export function matchTotp(secret,code,lastStep=-1,now=Math.floor(Date.now()/30000)){
 if(!/^[0-9]{6}$/.test(String(code)))return null;
 for(const step of [now-1,now,now+1])if(step>lastStep&&totpStep(secret,step)===String(code))return step;
 return null;
}
