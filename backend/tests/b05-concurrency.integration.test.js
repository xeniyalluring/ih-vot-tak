import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {Pool} from 'pg';
import {randomUUID, randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname} from 'node:path';
import {hashPassword, totpStep} from '../auth.js';
import {seal} from '../mfa-crypto.js';

// B05: concurrent requests — one event_id accepted once, one ledger row per
// claim under a race, pending claims never change the balance.
// Runs only against a disposable, migrated PostgreSQL test database.
const url = process.env.TEST_DATABASE_URL;
const BACKEND = dirname(dirname(fileURLToPath(import.meta.url)));

let pool, U, V, R;
let child, base;

async function seedUser(role, password, mfaSecretHex) {
  const id = randomUUID();
  const email = `${id}@test.local`;
  const hash = await hashPassword(password);
  const sealed = mfaSecretHex ? seal(mfaSecretHex) : null;
  await pool.query('INSERT INTO users(id,email,password_hash,role,email_verified,mfa_secret,mfa_last_step) VALUES($1,$2,$3,$4,true,$5,-1)', [id, email, hash, role, sealed]);
  return {id, email, password, mfaSecretHex};
}

async function login(u) {
  const body = {email: u.email, password: u.password};
  if (u.mfaSecretHex) body.mfaCode = totpStep(u.mfaSecretHex);
  const r = await fetch(base + '/v1/auth/login', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
  assert.equal(r.status, 200, `login ${u.email}: ${r.status}`);
  return (await r.json()).accessToken;
}

async function api(token, method, path, payload) {
  const r = await fetch(base + path, {
    method,
    headers: {...(token ? {authorization: 'Bearer ' + token} : {}), ...(payload ? {'content-type': 'application/json'} : {})},
    body: payload ? JSON.stringify(payload) : undefined,
  });
  let data = null;
  try { data = await r.json(); } catch {}
  return {status: r.status, data};
}

before(async () => {
  if (!url) return;
  pool = new Pool({connectionString: url});
  process.env.MFA_ENCRYPTION_KEY = randomBytes(32).toString('base64');
  U = await seedUser('user', 'user-password-12345');
  V = await seedUser('user', 'user-password-12345');
  R = await seedUser('reviewer', 'reviewer-password-12345', randomBytes(20).toString('hex'));
});

after(async () => {
  if (!pool) return;
  if (child) child.kill('SIGTERM');
  const ids = [U.id, V.id, R.id];
  await pool.query('DELETE FROM ledger WHERE user_id = ANY($1::uuid[])', [ids]);
  await pool.query('DELETE FROM claims WHERE user_id = ANY($1::uuid[])', [ids]);
  await pool.query('DELETE FROM security_audit WHERE user_id = ANY($1::uuid[])', [ids]);
  await pool.query('DELETE FROM mfa_reissues WHERE user_id = ANY($1::uuid[])', [ids]);
  await pool.query('DELETE FROM auth_tokens WHERE user_id = ANY($1::uuid[])', [ids]);
  await pool.query('DELETE FROM sessions WHERE user_id = ANY($1::uuid[])', [ids]);
  await pool.query('DELETE FROM auth_limits WHERE email = ANY($1::text[])', [[U.email, V.email, R.email]]);
  await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [ids]);
  await pool.end();
});

test('B05 DB: double event_id race — exactly one claim, the rest unique_violation', {skip: !url}, async () => {
  const eventId = 'race-event-' + randomUUID();
  const N = 8;
  const clients = await Promise.all(Array.from({length: N}, () => pool.connect()));
  let results;
  try {
    results = await Promise.all(clients.map(async c => {
      try {
        await c.query('BEGIN');
        await c.query("INSERT INTO claims(event_id,user_id,kind,content) VALUES($1,$2,'WRITE','abc')", [eventId, U.id]);
        await c.query('COMMIT');
        return {ok: true};
      } catch (e) {
        try { await c.query('ROLLBACK'); } catch {}
        return {ok: false, code: e.code};
      }
    }));
  } finally { clients.forEach(c => c.release()); }

  assert.equal(results.filter(r => r.ok).length, 1, 'exactly one insert may win the race');
  assert.deepEqual(results.filter(r => !r.ok).map(r => r.code), Array(N - 1).fill('23505'));
  const n = await pool.query('SELECT count(*)::int AS n FROM claims WHERE event_id=$1', [eventId]);
  assert.equal(n.rows[0].n, 1);
  const bal = await pool.query('SELECT count(*)::int AS n FROM ledger l JOIN claims c ON c.id=l.claim_id WHERE c.event_id=$1', [eventId]);
  assert.equal(bal.rows[0].n, 0, 'a pending claim must not create a ledger row');
});

test('B05 DB: double ledger write race for one claim_id — exactly one row', {skip: !url}, async () => {
  const claimId = randomUUID();
  await pool.query("INSERT INTO claims(id,event_id,user_id,kind,content,status,amount) VALUES($1,$2,$3,'WRITE',NULL,'approved',4)", [claimId, 'race-ledger-' + randomUUID(), U.id]);
  const N = 8;
  const clients = await Promise.all(Array.from({length: N}, () => pool.connect()));
  let results;
  try {
    results = await Promise.all(clients.map(async c => {
      try {
        await c.query('BEGIN');
        await c.query("INSERT INTO ledger(claim_id,user_id,kind,amount) VALUES($1,$2,'WRITE',4)", [claimId, U.id]);
        await c.query('COMMIT');
        return {ok: true};
      } catch (e) {
        try { await c.query('ROLLBACK'); } catch {}
        return {ok: false, code: e.code};
      }
    }));
  } finally { clients.forEach(c => c.release()); }

  assert.equal(results.filter(r => r.ok).length, 1, 'UNIQUE(ledger.claim_id) lets exactly one row through');
  assert.deepEqual(results.filter(r => !r.ok).map(r => r.code), Array(N - 1).fill('23505'));
  const sum = await pool.query('SELECT count(*)::int AS n, COALESCE(sum(amount),0)::int AS s FROM ledger WHERE claim_id=$1', [claimId]);
  assert.deepEqual(sum.rows[0], {n: 1, s: 4}, 'balance for the claim is credited once');
  await pool.query('DELETE FROM ledger WHERE claim_id=$1', [claimId]);
  await pool.query('DELETE FROM claims WHERE id=$1', [claimId]);
});

test('B05 API: concurrent submit, concurrent approve, pending claims do not change balance', {skip: !url}, async () => {
  const appUrl = new URL(url); appUrl.username = 'ihvt_app'; appUrl.password = '';
  const port = 3210 + Math.floor(Math.random() * 400);
  base = `http://127.0.0.1:${port}`;
  let logs = '';
  child = spawn(process.execPath, ['server.js'], {
    cwd: BACKEND,
    env: {...process.env, DATABASE_URL: appUrl.toString(), PORT: String(port)},
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', d => { logs += d; });
  child.stderr.on('data', d => { logs += d; });

  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(base + '/health'); if (r.ok) break; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  const health = await fetch(base + '/health');
  assert.equal(health.status, 200, 'API must start with the unprivileged ihvt_app role:\n' + logs);

  const tokenU = await login(U);
  const tokenV = await login(V);
  const tokenR = await login(R);

  // 1. A plain user cannot decide claims.
  const c0 = await api(tokenU, 'POST', '/v1/claims', {eventId: 'evt-owner-' + randomUUID(), kind: 'WRITE', text: 'hello'});
  assert.equal(c0.status, 202);
  assert.equal((await api(tokenU, 'POST', `/internal/claims/${c0.data.id}/approve`)).status, 403, 'user cannot approve');

  // 2. Another user cannot read the claim.
  assert.equal((await api(tokenV, 'GET', `/v1/claims/${c0.data.id}`)).status, 404, 'B must not read claim of A');

  // 3. Concurrent double submit of one event_id: one 202, the rest 409.
  const eventId = 'evt-race-' + randomUUID();
  const submissions = await Promise.all(Array.from({length: 8}, () =>
    api(tokenU, 'POST', '/v1/claims', {eventId, kind: 'WRITE', text: 'hello'})));
  const statuses = submissions.map(s => s.status).sort();
  assert.deepEqual(statuses, [202, 409, 409, 409, 409, 409, 409, 409], 'duplicate_event 409 for the losers');
  const rows = await pool.query('SELECT id, status FROM claims WHERE event_id=$1', [eventId]);
  assert.equal(rows.rowCount, 1);
  const claim = rows.rows[0];
  assert.equal(claim.status, 'pending');

  // 4. A pending claim (and even a forged amount on it) does not change the balance.
  await pool.query('UPDATE claims SET amount=500 WHERE id=$1', [claim.id]);
  const beforeApprove = await api(tokenU, 'GET', '/v1/balance');
  assert.deepEqual(beforeApprove.data, {watch: 0, write: 0, currency: 'DEMO_KZT'});
  const ledgerPending = await pool.query('SELECT count(*)::int AS n FROM ledger WHERE claim_id=$1', [claim.id]);
  assert.equal(ledgerPending.rows[0].n, 0);
  await pool.query('UPDATE claims SET amount=0 WHERE id=$1', [claim.id]);

  // 5. Concurrent approve of the same claim: one 200, the rest 409, one ledger row.
  const approvals = await Promise.all(Array.from({length: 4}, () =>
    api(tokenR, 'POST', `/internal/claims/${claim.id}/approve`)));
  assert.deepEqual(approvals.map(a => a.status).sort(), [200, 409, 409, 409], 'only one approval wins FOR UPDATE');
  const ledger = await pool.query('SELECT count(*)::int AS n, COALESCE(sum(amount),0)::int AS s FROM ledger WHERE claim_id=$1', [claim.id]);
  assert.deepEqual(ledger.rows[0], {n: 1, s: 5}, 'one ledger row with the content length once');
  const afterApprove = await api(tokenU, 'GET', '/v1/balance');
  assert.deepEqual(afterApprove.data, {watch: 0, write: 5, currency: 'DEMO_KZT'});

  // 6. Rejected claim adds nothing to ledger or balance.
  const cRej = await api(tokenU, 'POST', '/v1/claims', {eventId: 'evt-rej-' + randomUUID(), kind: 'WATCH', text: 'abc'});
  assert.equal(cRej.status, 202);
  const rej = await api(tokenR, 'POST', `/internal/claims/${cRej.data.id}/reject`);
  assert.equal(rej.status, 200);
  assert.equal(rej.data.decision, 'rejected');
  assert.equal(rej.data.amount, 0);
  const ledgerRej = await pool.query('SELECT count(*)::int AS n FROM ledger WHERE claim_id=$1', [cRej.data.id]);
  assert.equal(ledgerRej.rows[0].n, 0);
  assert.deepEqual((await api(tokenU, 'GET', '/v1/balance')).data, {watch: 0, write: 5, currency: 'DEMO_KZT'});
});
