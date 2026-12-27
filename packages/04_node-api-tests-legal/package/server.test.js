import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import os from 'node:os';import path from 'node:path';
const dir=mkdtempSync(path.join(os.tmpdir(),'ihvt-'));
const port=32000+Math.floor(Math.random()*20000);
const child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:String(port),DATA_FILE:path.join(dir,'db.json'),ADMIN_TOKEN:'admin-secret-test',USER_TOKENS_JSON:JSON.stringify({alice:'alice-secret-test',bob:'bob-secret-test'})},stdio:'ignore'});
const base=`http://127.0.0.1:${port}`;
async function request(route,method='GET',token='',body){return fetch(base+route,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined})}
async function ready(){for(let i=0;i<100;i++){try{if((await request('/health')).ok)return}catch{}await new Promise(r=>setTimeout(r,30))}throw Error('server not ready')}
test('API: authentication, isolation, duplicate events, approval once, balance',async()=>{try{
 await ready();assert.equal((await request('/v1/balance')).status,401);
 const body={eventId:'unique-event-0001',type:'WRITE',text:'Привет'};
 const r=await request('/v1/claims','POST','alice-secret-test',body);assert.equal(r.status,202);const claim=await r.json();
 assert.equal((await request('/v1/claims','POST','alice-secret-test',body)).status,409);
 assert.equal((await request('/v1/claims','POST','bob-secret-test',body)).status,409);
 assert.equal((await request('/v1/claims/'+claim.id,'GET','bob-secret-test')).status,404);
 assert.equal((await request('/internal/claims/'+claim.id+'/approve','POST','alice-secret-test')).status,403);
 const a=await request('/internal/claims/'+claim.id+'/approve','POST','admin-secret-test');assert.equal(a.status,200);assert.equal((await a.json()).amount,6);
 assert.equal((await request('/internal/claims/'+claim.id+'/approve','POST','admin-secret-test')).status,409);
 assert.equal((await (await request('/v1/balance','GET','alice-secret-test')).json()).write,6);
 assert.equal((await (await request('/v1/balance','GET','bob-secret-test')).json()).write,0);
 assert.equal((await request('/v1/claims','POST','alice-secret-test',{eventId:'another-event-0002',type:'WRITE',text:''})).status,400);
 }finally{child.kill();rmSync(dir,{recursive:true,force:true})}});
