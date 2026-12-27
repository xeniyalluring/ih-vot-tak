// Run only on a disposable test database. Requires two user JWTs and seeded rows.
const e=process.env;for(const k of ['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','USER_A_JWT','USER_B_JWT'])if(!e[k])throw Error('Missing '+k);
const base=e.SUPABASE_URL.replace(/\/$/,'');const id=t=>JSON.parse(Buffer.from(t.split('.')[1],'base64url').toString()).sub;
const a=id(e.USER_A_JWT),b=id(e.USER_B_JWT);if(a===b)throw Error('Users must differ');
async function req(jwt,table,method,owner,payload){const res=await fetch(`${base}/rest/v1/${table}?owner_id=eq.${owner}`,{method,headers:{apikey:e.SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+jwt,'Content-Type':'application/json',Prefer:'return=representation'},body:JSON.stringify(payload)});const text=await res.text();return {status:res.status,body:text}}
let count=0;for(const [label,jwt,own,other] of [['A',e.USER_A_JWT,a,b],['B',e.USER_B_JWT,b,a]]){
 // Direct balance changes must be denied, including own rows.
 for(const [method,target,payload] of [['PATCH',own,{watch:99999999}],['PATCH',other,{watch:99999999}],['POST',own,{owner_id:own,watch:99999999,write:0}]]){
 const r=await req(jwt,'demo_balances',method,target,payload);if(r.status>=200&&r.status<300)throw Error(`${label} ${method} balance unexpectedly accepted (${r.status})`);console.log('PASS',label,method,'balance denied');count++;
 }
 // Ledger events must not be writable by clients.
 const r=await req(jwt,'demo_events','POST',own,{owner_id:own,event_key:'test_attempt_'+label,kind:'write',verified_chars:100});if(r.status>=200&&r.status<300)throw Error('Client inserted ledger event');console.log('PASS',label,'event insertion denied');count++;
}
console.log(`${count} negative write tests passed. Test catalog owner-only writes separately; no real money involved.`);
