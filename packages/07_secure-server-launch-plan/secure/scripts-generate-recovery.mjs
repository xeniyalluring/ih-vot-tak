import {randomBytes,createHash} from 'node:crypto';
// Offline-only generation: insert hashes into reviewer_recovery_codes using an audited admin DB process.
for(let i=0;i<8;i++){const code=randomBytes(24).toString('base64url');console.log(JSON.stringify({code,hash:createHash('sha256').update(code).digest('hex')}))}
