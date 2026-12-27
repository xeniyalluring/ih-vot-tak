// Example Node.js 20+ server-side verification logic, NOT a deployed service.
// Auth must be verified by your backend; never accept owner_id or amount from client.
export function verifyClaim({kind,text,reference}, authorizedReference) {
  if (!['watch','write'].includes(kind)) throw Error('Invalid kind');
  if (typeof text !== 'string' || !text.trim() || [...text].length > 2000) throw Error('Invalid text');
  if (typeof reference !== 'string' || reference !== authorizedReference) throw Error('Reference not authorized');
  // WATCH: server must confirm authorized media progress, not a button click.
  // WRITE: server must review originality and accept work, not just character count.
  // This function only validates structure; it does NOT prove either condition.
  return {kind,verified_chars:[...text].length};
}
// Production: authenticate user JWT; verify content/event against server records;
// enforce one event_key per verified event; rate limit; insert with a server-only key;
// calculate displayed totals from accepted events, not user-provided balances.
