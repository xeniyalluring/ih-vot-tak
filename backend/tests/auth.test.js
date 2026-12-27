import {test} from 'node:test';import assert from 'node:assert/strict';
import {hashPassword,verifyPassword,newToken,tokenHash,validEmail,validPassword} from '../auth.js';
test('password hashing and verification',async()=>{const h=await hashPassword('secure-password-123');assert.notEqual(h,'secure-password-123');assert.equal(await verifyPassword('secure-password-123',h),true);assert.equal(await verifyPassword('wrong',h),false)});
test('tokens are random and hash consistently',()=>{const a=newToken(),b=newToken();assert.notEqual(a,b);assert.equal(tokenHash(a),tokenHash(a));assert.notEqual(tokenHash(a),a)});
test('credential input validation',()=>{assert.equal(validPassword('short'),false);assert.equal(validPassword('long-password-123'),true);assert.equal(validEmail('name@example.com'),true);assert.equal(validEmail('invalid'),false)});
