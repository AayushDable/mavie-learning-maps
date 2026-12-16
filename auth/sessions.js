// Server-side sessions. The cookie holds only a random token; we store its SHA-256 hash.
// stage 'password' = password OK but MFA not finished (can only call the MFA / change-password endpoints).
// stage 'full'     = fully signed in.
import crypto from 'crypto';

const FULL_TTL = 12 * 3600e3;     // sliding: 12 h of inactivity
const FULL_MAX = 7 * 24 * 3600e3; // absolute: 7 days
const PENDING_TTL = 10 * 60e3;    // 10 min to finish MFA
const sessions = new Map();
const hash = t => crypto.createHash('sha256').update(t).digest('hex');

export function create(userId, stage) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  sessions.set(hash(token), { userId, stage, created: now, seen: now, tries: 0 });
  return token;
}
export function get(token) {
  if (!token) return null;
  const k = hash(token), s = sessions.get(k);
  if (!s) return null;
  const now = Date.now();
  const ttl = s.stage === 'full' ? FULL_TTL : PENDING_TTL;
  if (now - s.seen > ttl || now - s.created > (s.stage === 'full' ? FULL_MAX : PENDING_TTL)) { sessions.delete(k); return null; }
  if (s.stage === 'full') s.seen = now;
  return s;
}
export const destroy = token => { if (token) sessions.delete(hash(token)); };
export function destroyForUser(userId, exceptToken) {
  const keep = exceptToken ? hash(exceptToken) : null;
  for (const [k, s] of sessions) if (s.userId === userId && k !== keep) sessions.delete(k);
}
setInterval(() => { for (const [k, s] of sessions) if (!get_alive(s)) sessions.delete(k); }, 10 * 60e3).unref();
function get_alive(s) {
  const now = Date.now();
  return s.stage === 'full' ? now - s.seen <= FULL_TTL && now - s.created <= FULL_MAX : now - s.created <= PENDING_TTL;
}
