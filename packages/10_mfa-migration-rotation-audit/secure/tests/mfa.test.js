import {test} from 'node:test';import assert from 'node:assert/strict';import {totpStep,matchTotp} from '../auth.js';
test('reviewer TOTP and replay protection',()=>{const secret='11'.repeat(20),step=100000,code=totpStep(secret,step);assert.equal(matchTotp(secret,code,-1,step),step);assert.equal(matchTotp(secret,code,step,step),null);assert.equal(matchTotp(secret,'bad',-1,step),null)});
