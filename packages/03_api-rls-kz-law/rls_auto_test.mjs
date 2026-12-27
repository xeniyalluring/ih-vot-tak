// Run: SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... USER_A_JWT=... USER_B_JWT=... node rls_auto_test.mjs
// Two REAL test users must each have a demo_balances row. No writes are made.
const env=process.env;
for(const key of ['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','USER_A_JWT','USER_B_JWT']) if(!env[key]) throw Error(`Missing ${key}`);
const base=env.SUPABASE_URL.replace(/\/$/,'');
if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base)) throw Error('Invalid project URL');
async function get(jwt,table){const response=await fetch(`${base}/rest/v1/${table}?select=owner_id`,{headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${jwt}`}});if(!response.ok)throw Error(`${table}: HTTP ${response.status}`);return response.json()}
function userId(jwt){const payload=jwt.split('.')[1];if(!payload)throw Error('Invalid JWT');const json=JSON.parse(Buffer.from(payload,'base64url').toString());if(!/^[0-9a-f-]{36}$/i.test(json.sub||''))throw Error('Invalid JWT subject');return json.sub}
const a=userId(env.USER_A_JWT),b=userId(env.USER_B_JWT);if(a===b)throw Error('Test users must differ');
let passed=0;for(const [name,jwt,own,other] of [['A',env.USER_A_JWT,a,b],['B',env.USER_B_JWT,b,a]]){
 for(const table of ['demo_balances','demo_events','catalog_snapshots']){
  const rows=await get(jwt,table);if(!Array.isArray(rows)||rows.some(r=>r.owner_id!==own||r.owner_id===other))throw Error(`${name} leaked ${table}`);
  if(table==='demo_balances'&&!rows.length)throw Error(`${name} has no seeded balance; test inconclusive`);
  console.log(`PASS ${name}: isolated ${table}`);passed++;
 }
}
console.log(`PASS ${passed} read-isolation checks. NOTE: write permissions require separate API tests.`);
