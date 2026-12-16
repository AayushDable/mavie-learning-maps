// User + audit storage in PostgreSQL (works with Percona Distribution for PostgreSQL, including its encrypted/TDE setups:
// encryption at rest is transparent to the app, so this is an ordinary connection).
// Connect with DATABASE_URL=postgres://user:pass@host:5432/percona   (or the standard PGHOST/PGUSER/PGPASSWORD/PGDATABASE vars)
// TLS: add ?sslmode=require to the URL, or set PGSSLMODE=require (verify-full + PGSSLROOTCERT for a private CA).
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import pg from 'pg';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL || undefined, max: Number(process.env.PG_POOL_MAX) || 10, connectionTimeoutMillis: 8000 });
pool.on('error', err => console.error('Postgres pool error:', err.message)); // idle-client errors must not crash the server

export async function initDb() {
  if (!process.env.DATABASE_URL && !process.env.PGHOST && !process.env.PGDATABASE) {
    throw new Error('No database configured. Set DATABASE_URL=postgres://user:pass@host:5432/percona in .env');
  }
  await pool.query(fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8'));
}

export const normName = s => String(s || '').trim().toLowerCase();
export const validUsername = s => /^[a-z0-9._-]{3,32}$/.test(s);

const fromRow = r => r && ({
  id: r.id, username: r.username, role: r.role, passwordHash: r.password_hash,
  mustChangePassword: r.must_change_password, disabled: r.disabled, mfa: r.mfa,
  resetPasswordAt: r.reset_password_at, resetMfaAt: r.reset_mfa_at, resetMfaVerified: r.reset_mfa_verified,
  tempExpiresAt: r.temp_password_expires_at,
  createdAt: r.created_at, createdBy: r.created_by, lastLoginAt: r.last_login_at
});
const one = async (sql, args) => fromRow((await pool.query(sql, args)).rows[0]);
export const EMPTY_MFA = { enabled: false, secret: null, pendingSecret: null, lastStep: -1, recovery: [] };

export const findByName = name => one('SELECT * FROM app_users WHERE username = $1', [normName(name)]);
export const findById = id => /^[0-9a-f-]{36}$/i.test(String(id)) ? one('SELECT * FROM app_users WHERE id = $1', [id]) : null;
export async function listUsers() { return (await pool.query('SELECT * FROM app_users ORDER BY created_at')).rows.map(fromRow); }
export const countUsers = async () => (await pool.query('SELECT count(*)::int AS n FROM app_users')).rows[0].n;

// Returns null if the username is taken (unique constraint), so two admins racing can't both win.
export async function addUser({ username, role, passwordHash, createdBy, mustChangePassword = true }) {
  try {
    return await one(
      `INSERT INTO app_users (id, username, role, password_hash, must_change_password, created_by, temp_password_expires_at)
       VALUES ($1,$2,$3,$4,$5,$6, CASE WHEN $5::boolean THEN now() + interval '72 hours' END) RETURNING *`,
      [crypto.randomUUID(), normName(username), role, passwordHash, mustChangePassword, createdBy || null]);
  } catch (e) { if (e.code === '23505') return null; throw e; }
}

const COLS = { passwordHash: 'password_hash', mustChangePassword: 'must_change_password', lastLoginAt: 'last_login_at', mfa: 'mfa' };
// Whitelisted partial update: updateUser(id, { passwordHash, mustChangePassword, mfa, lastLoginAt })
export async function updateUser(id, patch) {
  const sets = [], args = [id];
  for (const [k, v] of Object.entries(patch)) {
    if (!COLS[k]) throw new Error('bad column ' + k);
    args.push(v); sets.push(`${COLS[k]} = $${args.length}`);
  }
  return one(`UPDATE app_users SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, args);
}

/* ---- atomic MFA operations: safe even if two requests arrive at the same instant ---- */
// Accept a TOTP time step only if it is newer than the last one used. Returns true if this call won.
export async function consumeTotpStep(id, step) {
  const r = await pool.query(
    `UPDATE app_users SET mfa = jsonb_set(mfa, '{lastStep}', to_jsonb($2::bigint))
     WHERE id = $1 AND COALESCE((mfa->>'lastStep')::bigint, -1) < $2::bigint`, [id, step]);
  return r.rowCount === 1;
}
// Burn a recovery code (single use). Returns true if it existed and was removed by this call.
export async function consumeRecoveryCode(id, hash) {
  const r = await pool.query(
    `UPDATE app_users SET mfa = jsonb_set(mfa, '{recovery}', (mfa->'recovery') - $2::text)
     WHERE id = $1 AND jsonb_exists(mfa->'recovery', $2::text)`, [id, hash]);
  return r.rowCount === 1;
}

export const setPendingSecret = (id, sealed) => pool.query(
  `UPDATE app_users SET mfa = jsonb_set(mfa, '{pendingSecret}', to_jsonb($2::text)) WHERE id = $1 AND NOT COALESCE((mfa->>'enabled')::boolean, false)`, [id, sealed]);
// Promote the pending secret to the live one. Only succeeds once, and only if MFA is not already on.
export async function enableMfa(id, step, recoveryHashes) {
  const r = await pool.query(
    `UPDATE app_users SET mfa = jsonb_build_object('enabled', true, 'secret', mfa->'pendingSecret', 'pendingSecret', null,
                                                    'lastStep', $2::bigint, 'recovery', $3::jsonb)
     WHERE id = $1 AND NOT COALESCE((mfa->>'enabled')::boolean, false) AND mfa->>'pendingSecret' IS NOT NULL`,
    [id, step, JSON.stringify(recoveryHashes)]);
  return r.rowCount === 1;
}
export const replaceRecovery = (id, hashes) => pool.query(
  `UPDATE app_users SET mfa = jsonb_set(mfa, '{recovery}', $2::jsonb) WHERE id = $1`, [id, JSON.stringify(hashes)]);
// Used by `npm run create-admin`: make this account an enabled admin with a fresh temporary password and no MFA.
export const resetAsAdmin = (id, passwordHash) => one(
  `UPDATE app_users SET role = 'admin', disabled = false, password_hash = $2, must_change_password = true, mfa = $3, reset_password_at = NULL, reset_mfa_at = NULL, reset_mfa_verified = false, temp_password_expires_at = now() + interval '72 hours' WHERE id = $1 RETURNING *`,
  [id, passwordHash, EMPTY_MFA]);

/* ---- changes that must never leave the system without an active admin ---- */
export class LastAdminError extends Error {}
async function adminTx(fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(7001)'); // serialises admin-affecting changes
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
  finally { c.release(); }
}
async function guardedChange(id, apply, wouldRemoveAdmin) {
  return adminTx(async c => {
    const cur = fromRow((await c.query('SELECT * FROM app_users WHERE id = $1 FOR UPDATE', [id])).rows[0]);
    if (!cur) return null;
    if (cur.role === 'admin' && !cur.disabled && wouldRemoveAdmin(cur)) {
      const n = (await c.query(`SELECT count(*)::int AS n FROM app_users WHERE role = 'admin' AND NOT disabled`)).rows[0].n;
      if (n <= 1) throw new LastAdminError('There must always be at least one active admin.');
    }
    return fromRow((await apply(c)).rows[0]) || cur;
  });
}
export const setRole = (id, role) => guardedChange(id, c => c.query('UPDATE app_users SET role = $2 WHERE id = $1 RETURNING *', [id, role]), () => role !== 'admin');
export const setDisabled = (id, disabled) => guardedChange(id, c => c.query('UPDATE app_users SET disabled = $2 WHERE id = $1 RETURNING *', [id, disabled]), () => disabled);
export async function removeUser(id) {
  const r = await guardedChange(id, c => c.query('DELETE FROM app_users WHERE id = $1 RETURNING *', [id]), () => true);
  return !!r;
}

// What is safe to send to a browser: never hashes, secrets or recovery codes.
export const publicUser = u => ({
  id: u.id, username: u.username, role: u.role, disabled: !!u.disabled,
  mfaEnabled: !!u.mfa.enabled, mustChangePassword: !!u.mustChangePassword,
  resetPassword: !!u.resetPasswordAt, resetMfa: !!u.resetMfaAt, resetMfaVerified: !!u.resetMfaVerified,
  tempExpired: tempExpired(u),
  createdAt: u.createdAt, lastLoginAt: u.lastLoginAt
});

/* ---- audit trail ---- */
export function audit(ip, event, detail = {}) {
  pool.query('INSERT INTO app_audit_log (ip, event, detail) VALUES ($1,$2,$3)', [ip || null, event, detail])
    .catch(err => console.error('audit write failed:', err.message, JSON.stringify({ event, detail })));
}

/* ---- reset requests. request* returns true only when a new alert is due (at most one per hour) ---- */
const STALE = "now() - interval '1 hour'";
export const requestPasswordReset = async id => (await pool.query(
  `UPDATE app_users SET reset_password_at = now() WHERE id = $1 AND (reset_password_at IS NULL OR reset_password_at < ${STALE})`, [id])).rowCount === 1;
export const requestMfaReset = async (id, verified) => (await pool.query(
  `UPDATE app_users SET reset_mfa_at = now(), reset_mfa_verified = reset_mfa_verified OR $2::boolean
   WHERE id = $1 AND (reset_mfa_at IS NULL OR reset_mfa_at < ${STALE} OR ($2::boolean AND NOT reset_mfa_verified))`, [id, verified])).rowCount === 1;
export const clearPasswordRequest = id => pool.query('UPDATE app_users SET reset_password_at = NULL WHERE id = $1', [id]);
export const clearMfaRequest = id => pool.query('UPDATE app_users SET reset_mfa_at = NULL, reset_mfa_verified = false WHERE id = $1', [id]);

export const tempExpired = u => !!(u.mustChangePassword && u.tempExpiresAt && new Date(u.tempExpiresAt) < new Date());
export const startTempExpiry = id => pool.query("UPDATE app_users SET temp_password_expires_at = now() + interval '72 hours' WHERE id = $1", [id]);
