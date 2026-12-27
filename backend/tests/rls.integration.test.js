import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {Pool} from 'pg';
import {randomUUID} from 'node:crypto';
// B04: row-level security isolation between two users.
// Runs only against a disposable, migrated PostgreSQL test database:
//   TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55432/ihvt_test
const url = process.env.TEST_DATABASE_URL;
const APP_ROLE = 'ihvt_app';

let pool, A, B, C;
const newHash = () => randomUUID().replaceAll('-', '').repeat(2);

async function asApp(userId, fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SET LOCAL ROLE ${APP_ROLE}`);
    if (userId) await c.query("SELECT set_config('app.user_id',$1,true)", [userId]);
    const r = await fn(c);
    await c.query('ROLLBACK');
    return r;
  } catch (e) {
    try { await c.query('ROLLBACK'); } catch {}
    throw e;
  } finally { c.release(); }
}

async function txAsApp(appPool, userId, fn) {
  const c = await appPool.connect();
  try {
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.user_id',$1,true)", [userId]);
    const r = await fn(c);
    await c.query('ROLLBACK');
    return r;
  } catch (e) {
    try { await c.query('ROLLBACK'); } catch {}
    throw e;
  } finally { c.release(); }
}

async function seedUser(role) {
  const id = randomUUID();
  const email = `${id}@test.local`;
  await pool.query('INSERT INTO users(id,email,password_hash,role,email_verified) VALUES($1,$2,$3,$4,true)', [id, email, 'test-hash', role]);
  return {id, email};
}

async function seedRows(u, withMfaReissue) {
  u.sessionId = randomUUID();
  await pool.query("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')", [u.sessionId, u.id, newHash()]);
  u.tokenHash = newHash();
  await pool.query("INSERT INTO auth_tokens(token_hash,user_id,purpose,expires_at) VALUES($1,$2,'verify',now()+interval '1 hour')", [u.tokenHash, u.id]);
  u.claimPendingId = randomUUID();
  await pool.query("INSERT INTO claims(id,event_id,user_id,kind,content,status) VALUES($1,$2,$3,'WRITE','pending-claim','pending')", [u.claimPendingId, `evt-${randomUUID()}`, u.id]);
  u.claimApprovedId = randomUUID();
  await pool.query("INSERT INTO claims(id,event_id,user_id,kind,content,status,amount,decided_at) VALUES($1,$2,$3,'WRITE',NULL,'approved',7,now())", [u.claimApprovedId, `evt-${randomUUID()}`, u.id]);
  u.ledgerId = randomUUID();
  await pool.query("INSERT INTO ledger(id,claim_id,user_id,kind,amount) VALUES($1,$2,$3,'WRITE',7)", [u.ledgerId, u.claimApprovedId, u.id]);
  u.recoveryHash = newHash();
  await pool.query('INSERT INTO reviewer_recovery_codes(user_id,code_hash) VALUES($1,$2)', [u.id, u.recoveryHash]);
  const a = await pool.query("INSERT INTO security_audit(user_id,action) VALUES($1,'seeded') RETURNING id", [u.id]);
  u.auditId = a.rows[0].id;
  if (withMfaReissue) await pool.query("INSERT INTO mfa_reissues(user_id,secret,expires_at) VALUES($1,'sealed-secret',now()+interval '5 minutes')", [u.id]);
}

before(async () => {
  if (!url) return;
  pool = new Pool({connectionString: url});
  A = await seedUser('user');
  B = await seedUser('reviewer');
  C = await seedUser('user');
  await seedRows(A, true);
  await seedRows(B, true);
  await seedRows(C, false);
});

after(async () => {
  if (!pool) return;
  const ids = [A.id, B.id, C.id];
  await pool.query('DELETE FROM ledger WHERE user_id = ANY($1::uuid[])', [ids]);
  await pool.query('DELETE FROM claims WHERE user_id = ANY($1::uuid[])', [ids]);
  await pool.query('DELETE FROM security_audit WHERE user_id = ANY($1::uuid[])', [ids]);
  await pool.end();
});

test('B04 schema: RLS enabled on all per-user tables and app role is unprivileged', {skip: !url}, async () => {
  const tables = ['users', 'sessions', 'claims', 'ledger', 'auth_tokens', 'reviewer_recovery_codes', 'security_audit', 'mfa_reissues'];
  const rls = await pool.query("SELECT relname, relrowsecurity FROM pg_class WHERE relname = ANY($1::text[]) AND relkind='r'", [tables]);
  assert.equal(rls.rowCount, tables.length);
  for (const row of rls.rows) assert.equal(row.relrowsecurity, true, `${row.relname} must have RLS enabled`);

  const global = await pool.query("SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('auth_limits','request_limits')");
  for (const row of global.rows) assert.equal(row.relrowsecurity, false, `${row.relname} is global by design`);

  const role = await pool.query("SELECT rolsuper, rolbypassrls, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname=$1", [APP_ROLE]);
  assert.equal(role.rowCount, 1);
  assert.deepEqual(role.rows[0], {rolsuper: false, rolbypassrls: false, rolcreatedb: false, rolcreaterole: false});

  const owner = await pool.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname='public' AND tableowner=$1", [APP_ROLE]);
  assert.equal(owner.rows[0].n, 0, 'ihvt_app must not own any table');

  const grants = await pool.query("SELECT count(DISTINCT table_name)::int AS n FROM information_schema.role_table_grants WHERE grantee=$1 AND table_schema='public'", [APP_ROLE]);
  assert.equal(grants.rows[0].n, 10, 'app role has DML on 10 tables (8 per-user + 2 global)');
});

test('B04: user A cannot read, update or delete B data (SELECT/UPDATE/DELETE per table)', {skip: !url}, async () => {
  const cases = [
    {table: 'users', owner: 'id', pk: ['id'], pkVals: () => [B.id], ownVals: () => [A.id],
      upd: 'UPDATE users SET email=email WHERE id=$1', del: 'DELETE FROM users WHERE id=$1',
      ins: {sql: "INSERT INTO users(id,email,password_hash) VALUES($1,$2,'h')", vals: () => [randomUUID(), `${randomUUID()}@test.local`]},
      ownSel: 'SELECT count(*)::int AS n FROM users WHERE id=$1'},
    {table: 'sessions', owner: 'user_id', pk: ['id'], pkVals: () => [B.sessionId], ownVals: () => [A.sessionId],
      upd: 'UPDATE sessions SET expires_at=expires_at WHERE id=$1', del: 'DELETE FROM sessions WHERE id=$1',
      ins: {sql: "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')", vals: () => [randomUUID(), B.id, newHash()]},
      ownSel: 'SELECT count(*)::int AS n FROM sessions WHERE user_id=$1'},
    {table: 'claims', owner: 'user_id', pk: ['id'], pkVals: () => [B.claimApprovedId], ownVals: () => [A.claimApprovedId],
      upd: 'UPDATE claims SET content=content WHERE id=$1', del: 'DELETE FROM claims WHERE id=$1',
      ins: {sql: "INSERT INTO claims(event_id,user_id,kind,content) VALUES($1,$2,'WRITE','x')", vals: () => [`evt-${randomUUID()}`, B.id]},
      ownSel: 'SELECT count(*)::int AS n FROM claims WHERE user_id=$1'},
    {table: 'ledger', owner: 'user_id', pk: ['id'], pkVals: () => [B.ledgerId], ownVals: () => [A.ledgerId],
      upd: 'UPDATE ledger SET amount=amount WHERE id=$1', del: 'DELETE FROM ledger WHERE id=$1',
      ins: {sql: "INSERT INTO ledger(claim_id,user_id,kind,amount) VALUES($1,$2,'WRITE',1)", vals: () => [B.claimPendingId, B.id]},
      ownSel: 'SELECT count(*)::int AS n FROM ledger WHERE user_id=$1'},
    {table: 'auth_tokens', owner: 'user_id', pk: ['token_hash'], pkVals: () => [B.tokenHash], ownVals: () => [A.tokenHash],
      upd: 'UPDATE auth_tokens SET expires_at=expires_at WHERE token_hash=$1', del: 'DELETE FROM auth_tokens WHERE token_hash=$1',
      ins: {sql: "INSERT INTO auth_tokens(token_hash,user_id,purpose,expires_at) VALUES($1,$2,'verify',now()+interval '1 hour')", vals: () => [newHash(), B.id]},
      ownSel: 'SELECT count(*)::int AS n FROM auth_tokens WHERE user_id=$1'},
    {table: 'reviewer_recovery_codes', owner: 'user_id', pk: ['user_id', 'code_hash'], pkVals: () => [B.id, B.recoveryHash], ownVals: () => [A.id, A.recoveryHash],
      upd: 'UPDATE reviewer_recovery_codes SET used_at=used_at WHERE user_id=$1 AND code_hash=$2', del: 'DELETE FROM reviewer_recovery_codes WHERE user_id=$1 AND code_hash=$2',
      ins: {sql: 'INSERT INTO reviewer_recovery_codes(user_id,code_hash) VALUES($1,$2)', vals: () => [B.id, newHash()]},
      ownSel: 'SELECT count(*)::int AS n FROM reviewer_recovery_codes WHERE user_id=$1'},
    {table: 'security_audit', owner: 'user_id', pk: ['id'], pkVals: () => [B.auditId], ownVals: () => [A.auditId],
      upd: 'UPDATE security_audit SET action=action WHERE id=$1', del: 'DELETE FROM security_audit WHERE id=$1',
      ins: {sql: "INSERT INTO security_audit(user_id,action) VALUES($1,'x')", vals: () => [B.id]},
      ownSel: 'SELECT count(*)::int AS n FROM security_audit WHERE user_id=$1'},
    {table: 'mfa_reissues', owner: 'user_id', pk: ['user_id'], pkVals: () => [B.id], ownVals: () => [A.id],
      upd: 'UPDATE mfa_reissues SET expires_at=expires_at WHERE user_id=$1', del: 'DELETE FROM mfa_reissues WHERE user_id=$1',
      ins: {sql: "INSERT INTO mfa_reissues(user_id,secret,expires_at) VALUES($1,'x',now()+interval '1 hour')", vals: () => [C.id]},
      ownSel: 'SELECT count(*)::int AS n FROM mfa_reissues WHERE user_id=$1'},
  ];

  for (const t of cases) {
    const pkWhere = t.pk.map((c, i) => `${c}=$${i + 1}`).join(' AND ');

    const r = await asApp(A.id, async c => {
      const byOwner = (await c.query(`SELECT count(*)::int AS n FROM ${t.table} WHERE ${t.owner}=$1`, [B.id])).rows[0].n;
      const byPk = (await c.query(`SELECT count(*)::int AS n FROM ${t.table} WHERE ${pkWhere}`, t.pkVals())).rows[0].n;
      const upd = (await c.query(t.upd, t.pkVals())).rowCount;
      const del = (await c.query(t.del, t.pkVals())).rowCount;
      const own = (await c.query(`SELECT count(*)::int AS n FROM ${t.table} WHERE ${t.owner}=$1`, [A.id])).rows[0].n;
      return {byOwner, byPk, upd, del, own};
    });
    assert.equal(r.byOwner, 0, `${t.table}: A must not see rows of B`);
    assert.equal(r.byPk, 0, `${t.table}: A must not read B row by primary key`);
    assert.equal(r.upd, 0, `${t.table}: A must not update B row`);
    assert.equal(r.del, 0, `${t.table}: A must not delete B row`);
    assert.ok(r.own >= 1, `${t.table}: A still sees own rows`);

    // A cannot forge a row owned by B (or by anyone else)
    await assert.rejects(
      () => asApp(A.id, c => c.query(t.ins.sql, t.ins.vals())),
      {code: '42501'},
      `${t.table}: INSERT for another owner must be rejected by RLS`
    );
  }
});

test('B04: ledger and security_audit are append-only for the application role', {skip: !url}, async () => {
  const ledgerUpd = await asApp(A.id, c => c.query('UPDATE ledger SET amount=4 WHERE id=$1', [A.ledgerId]));
  const ledgerDel = await asApp(A.id, c => c.query('DELETE FROM ledger WHERE id=$1', [A.ledgerId]));
  assert.equal(ledgerUpd.rowCount, 0, 'ledger UPDATE must be denied');
  assert.equal(ledgerDel.rowCount, 0, 'ledger DELETE must be denied');
  await assert.rejects(
    () => asApp(A.id, c => c.query("INSERT INTO ledger(claim_id,user_id,kind,amount) VALUES($1,$2,'WRITE',1)", [A.claimPendingId, A.id])),
    {code: '42501'}, 'a plain user cannot write to ledger'
  );
  const auditUpd = await asApp(A.id, c => c.query("UPDATE security_audit SET action='x' WHERE id=$1", [A.auditId]));
  const auditDel = await asApp(A.id, c => c.query('DELETE FROM security_audit WHERE id=$1', [A.auditId]));
  assert.equal(auditUpd.rowCount, 0, 'security_audit UPDATE must be denied');
  assert.equal(auditDel.rowCount, 0, 'security_audit DELETE must be denied');
});

test('B04: no context and foreign context see nothing (fail closed)', {skip: !url}, async () => {
  const tables = ['users', 'sessions', 'claims', 'ledger', 'auth_tokens', 'reviewer_recovery_codes', 'security_audit', 'mfa_reissues'];
  for (const ctx of [null, randomUUID()]) {
    for (const table of tables) {
      const n = await asApp(ctx, async c => (await c.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n);
      assert.equal(n, 0, `${table}: rows leaked with context ${ctx}`);
    }
  }
  await assert.rejects(
    () => asApp(null, c => c.query("INSERT INTO users(email,password_hash) VALUES($1,'h')", [`${randomUUID()}@test.local`])),
    {code: '42501'}, 'INSERT without auth_flow context must fail'
  );
});

test('B04: app role cannot change schema or bypass RLS', {skip: !url}, async () => {
  await assert.rejects(() => asApp(A.id, c => c.query('CREATE TABLE public.rls_probe(id int)')), {code: '42501'});
  await assert.rejects(() => asApp(A.id, c => c.query('ALTER TABLE users DISABLE ROW LEVEL SECURITY')), {code: '42501'});
});

test('B04: direct connection as ihvt_app (no SET ROLE) is bound by RLS', {skip: !url}, async () => {
  const u = new URL(url); u.username = APP_ROLE; u.password = '';
  const appPool = new Pool({connectionString: u.toString()});
  const c = await appPool.connect();
  try {
    const who = await c.query('SELECT current_user, session_user');
    assert.deepEqual(who.rows[0], {current_user: APP_ROLE, session_user: APP_ROLE});
    assert.equal((await c.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 0, 'no context: no rows');
    await assert.rejects(() => c.query('SET ROLE postgres'), {code: '42501'});
    await assert.rejects(() => c.query('SET ROLE pg_read_all_data'), {code: '42501'});
    // with a user context in a transaction, only that user's rows are visible
    const seen = await txAsApp(appPool, A.id, c2 => c2.query('SELECT id FROM users'));
    assert.deepEqual(seen.rows.map(r => r.id), [A.id]);
  } finally { c.release(); await appPool.end(); }
});

test('B04: reviewer sees claims and ledger of others, plain user does not', {skip: !url}, async () => {
  const reviewer = await asApp(B.id, async c => ({
    claims: (await c.query('SELECT count(*)::int AS n FROM claims WHERE user_id=$1', [A.id])).rows[0].n,
    ledger: (await c.query('SELECT count(*)::int AS n FROM ledger WHERE user_id=$1', [A.id])).rows[0].n,
  }));
  assert.ok(reviewer.claims >= 2, 'reviewer must see claims for review');
  assert.ok(reviewer.ledger >= 1, 'reviewer must see ledger rows');

  const plain = await asApp(C.id, async c => ({
    claims: (await c.query('SELECT count(*)::int AS n FROM claims WHERE user_id=$1', [A.id])).rows[0].n,
  }));
  assert.equal(plain.claims, 0, 'plain user C must not see A claims');
});
