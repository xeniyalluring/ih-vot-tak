import {isIP} from 'node:net';
// Only loopback proxy is trusted; direct clients cannot inject forwarded IP.
export function clientIp(peer,forwarded){const p=peer?.replace(/^::ffff:/,'')||'';if(p!=='127.0.0.1'&&p!=='::1')return p||'unknown';const candidate=typeof forwarded==='string'?forwarded.trim():'';return isIP(candidate)?candidate:p}
