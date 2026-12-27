import {test} from 'node:test';import assert from 'node:assert/strict';
// Run only against a disposable, migrated PostgreSQL test database.
const url=process.env.TEST_DATABASE_URL;
test('PostgreSQL: unique event, ledger uniqueness, transaction rollback, isolation', {skip:!url},async()=>{
 const {Pool}=await import('pg');const pool=new Pool({connectionString:url});
 const {randomUUID}=await import('node:crypto');
 const a=randomUUID(),b=randomUUID(),event='integration-'+randomUUID();
 try{
 await pool.query("INSERT INTO users(id,email,password_hash,email_verified) VALUES($1,$2,'test',true),($3,$4,'test',true)",[a,a+'@example.test',b,b+'@example.test']);
 const c=await pool.query("INSERT INTO claims(event_id,user_id,kind,content) VALUES($1,$2,'WRITE','abc') RETURNING id",[event,a]);const id=c.rows[0].id;
 await assert.rejects(pool.query("INSERT INTO claims(event_id,user_id,kind,content) VALUES($1,$2,'WRITE','abc')",[event,b]),{code:'23505'});
 await pool.query("INSERT INTO ledger(claim_id,user_id,kind,amount) VALUES($1,$2,'WRITE',3)",[id,a]);
 await assert.rejects(pool.query("INSERT INTO ledger(claim_id,user_id,kind,amount) VALUES($1,$2,'WRITE',3)",[id,a]),{code:'23505'});
 const q=await pool.query('SELECT user_id,amount FROM ledger WHERE claim_id=$1',[id]);assert.equal(q.rows[0].user_id,a);assert.equal(q.rows[0].amount,3);
 const conn=await pool.connect();try{await conn.query('BEGIN');await conn.query("UPDATE users SET email_verified=false WHERE id=$1",[a]);await conn.query('ROLLBACK')}finally{conn.release()}
 const after=await pool.query('SELECT email_verified FROM users WHERE id=$1',[a]);assert.equal(after.rows[0].email_verified,true);
 }finally{await pool.query('DELETE FROM ledger WHERE user_id=$1 OR user_id=$2',[a,b]);await pool.query('DELETE FROM claims WHERE user_id=$1 OR user_id=$2',[a,b]);await pool.query('DELETE FROM users WHERE id=$1 OR id=$2',[a,b]);await pool.end()}
});
