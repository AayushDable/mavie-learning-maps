// Login, MFA, sessions, RBAC, admin user management.  mountAuth(app) wires it all into the Express app.
import express from 'express';
import path from 'path';
import QRCode from 'qrcode';
import { fileURLToPath } from 'url';
import * as C from './crypto.js';
import * as U from './store.js';
import * as SES from './sessions.js';
import { isDev } from './dev.js';
import { notifyAdmin } from './notify.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PAGES = path.join(__dirname, '..', 'authpages');
const ISSUER = process.env.MFA_ISSUER || 'Mavie Learning Maps';
const MFA_REQUIRED = String(process.env.MFA_REQUIRED ?? 'true').toLowerCase() !== 'false';
const COOKIE_SECURE = String(process.env.COOKIE_SECURE || '').toLowerCase() === 'true';

/* ---------- RBAC: roles → permissions. To add a role, add a line here (and to ROLES) ---------- */
export const ROLES = {
  admin: ['app:use', 'users:manage'],
  user: ['app:use']
};
export const can = (user, perm) => !!user && (ROLES[user.role] || []).includes(perm);

/* ---------- small helpers ---------- */
const fail = (res, status, message, extra = {}) => res.status(status).json({ error: { message }, ...extra });
function readCookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) { try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return null; } }
  }
  return null;
}
const setCookie = (req, res, token) =>
  res.append('Set-Cookie', `sid=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict${(req.secure || COOKIE_SECURE) ? '; Secure' : ''}`);
const clearCookie = res => res.append('Set-Cookie', 'sid=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');

const audit = (req, event, detail = {}) => U.audit(req.ip, event, detail);
// Express 4 does not catch rejected promises from async handlers; this forwards them to the error handler.
const ah = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/* ---------- rate limiting (in memory) ---------- */
const buckets = new Map();
function hit(key, limit, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.reset < now) b = { n: 0, reset: now + windowMs };
  b.n++; buckets.set(key, b);
  return b.n <= limit;
}
const locks = new Map(); // username -> { fails, until, last }
const isLocked = name => (locks.get(name)?.until || 0) > Date.now();
// 5 failures (password or MFA code) within 15 minutes lock the account for 15 minutes. A successful sign-in clears the count.
function noteFailure(name) {
  const now = Date.now();
  let l = locks.get(name);
  if (!l || (l.until && l.until < now) || now - l.last > 15 * 60e3) l = { fails: 0, until: 0, last: now };
  l.last = now;
  if (++l.fails >= 5) { l.until = now + 15 * 60e3; l.fails = 0; }
  locks.set(name, l);
}
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k);
  for (const [k, l] of locks) if (now - l.last > 30 * 60e3) locks.delete(k);
}, 5 * 60e3).unref();

/* ---------- session middleware ---------- */
export const loadSession = ah(async (req, res, next) => {
  const token = readCookie(req, 'sid');
  const s = SES.get(token);
  const user = s ? await U.findById(s.userId) : null;   // only requests that carry a live session touch the database
  if (s && (!user || user.disabled)) { SES.destroy(token); req.session = null; req.user = null; }
  else { req.sessionToken = token; req.session = s || null; req.user = user || null; }
  next();
});
const isFull = req => req.session && req.session.stage === 'full' && req.user;

// For API routes: JSON 401. For pages: redirect to login.
export const requireAuthApi = (req, res, next) =>
  isFull(req) ? next() : fail(res, 401, 'Please sign in.', { code: 'AUTH' });
export const requireAuthPage = (req, res, next) =>
  isFull(req) ? next() : res.redirect('login');
export const requirePerm = perm => (req, res, next) =>
  !isFull(req) ? fail(res, 401, 'Please sign in.', { code: 'AUTH' })
    : can(req.user, perm) ? next() : fail(res, 403, 'You do not have permission to do that.', { code: 'FORBIDDEN' });

// Reject cross-site state-changing requests (on top of SameSite=Strict cookies).
function sameOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const o = req.headers.origin;
  if (o) { try { if (new URL(o).host !== req.headers.host) return fail(res, 403, 'Cross-site request blocked.'); } catch { return fail(res, 403, 'Bad origin.'); } }
  next();
}

/* What must still happen before this session counts as fully signed in. */
function nextStep(user, s) {
  if (s.stage === 'full') return 'done';
  if (user.mfa.enabled && !s.mfaDone) return 'mfa';
  if (user.mustChangePassword) return 'change-password';
  if (!user.mfa.enabled && MFA_REQUIRED) return 'mfa-setup';
  return 'done';
}
// If nothing is left to do, swap the half-signed session for a full one (new token = no session fixation).
async function advance(req, res) {
  const step = nextStep(req.user, req.session);
  if (step === 'done' && req.session.stage !== 'full') {
    SES.destroy(req.sessionToken);
    const token = SES.create(req.user.id, 'full');
    setCookie(req, res, token);
    req.user = await U.updateUser(req.user.id, { lastLoginAt: new Date() });
    locks.delete(req.user.username);
    await U.clearPasswordRequest(req.user.id);
    audit(req, 'login', { user: req.user.username });
  }
  return step;
}
const me = (req, step) => ({ user: U.publicUser(req.user), next: step, mfaRequired: MFA_REQUIRED });

/* ---------- mount ---------- */
export function mountAuth(app) {
  app.use((req, res, next) => {            // basic hardening headers for everything
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
    next();
  });
  app.use(loadSession);

  /* --- pages --- */
  const noStore = (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); };
  const authCsp = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
  const page = file => (req, res) => { res.set('Content-Security-Policy', authCsp); res.sendFile(path.join(PAGES, file)); };
  app.get('/login', noStore, (req, res, next) => (isFull(req) ? res.redirect('./') : next()), page('login.html'));
  app.get('/account', noStore, requireAuthPage, page('account.html'));
  app.get('/admin', noStore, requireAuthPage, (req, res, next) => (can(req.user, 'users:manage') ? next() : res.redirect('./')), page('admin.html'));
  app.use('/auth-assets', express.static(PAGES, { index: false, extensions: [], setHeaders: r => r.setHeader('Cache-Control', 'no-cache') }));

  /* --- JSON API --- */
  app.use('/api', sameOrigin);                       // cross-site POSTs are refused for every API route
  const api = express.Router();
  api.use(express.json({ limit: '10kb' }), noStore);
  const ipLimit = (req, res, next) => hit('ip:' + req.ip, 40, 15 * 60e3) ? next() : fail(res, 429, 'Too many attempts. Try again in a few minutes.');

  api.get('/me', (req, res) => {
    if (!req.session) return fail(res, 401, 'Not signed in.', { code: 'AUTH' });
    res.json(me(req, nextStep(req.user, req.session)));
  });

  api.post('/login', ipLimit, ah(async (req, res) => {
    const name = U.normName(req.body?.username), pw = req.body?.password;
    if (typeof pw !== 'string' || !name || pw.length > 1024) return fail(res, 400, 'Enter your username and password.');
    const user = await U.findByName(name);
    if (isLocked(name)) { audit(req, 'login_locked', { user: name }); return fail(res, 429, 'Too many failed attempts. Try again in 15 minutes.'); }
    const ok = await C.verifyPassword(pw, user ? user.passwordHash : C.DUMMY_HASH);
    if (!user || !ok || user.disabled) {
      noteFailure(name); audit(req, 'login_failed', { user: name });
      return fail(res, 401, 'Wrong username or password.');
    }
    if (U.tempExpired(user)) {                               // checked after the password, so it reveals nothing to strangers
      audit(req, 'temp_password_expired', { user: name });
      return fail(res, 401, 'This temporary password has expired. Ask your administrator for a new one.');
    }
    SES.destroy(req.sessionToken);
    const token = SES.create(user.id, 'password');
    setCookie(req, res, token);
    req.user = user; req.session = SES.get(token); req.sessionToken = token;
    res.json(me(req, await advance(req, res)));   // signs them in fully if no MFA / password change is pending
  }));

  // Everything below needs at least a password-stage session.
  const needSession = (req, res, next) => (req.session ? next() : fail(res, 401, 'Please sign in.', { code: 'AUTH' }));

  api.post('/logout', (req, res) => {
    if (req.user) audit(req, 'logout', { user: req.user.username });
    SES.destroy(req.sessionToken); clearCookie(res); res.json({ ok: true });
  });

  // Step: enter the 6-digit code (or a recovery code).
  api.post('/mfa/verify', ipLimit, needSession, ah(async (req, res) => {
    const u = req.user, s = req.session;
    if (!u.mfa.enabled) return fail(res, 400, 'MFA is not set up for this account.');
    if (isLocked(u.username)) return fail(res, 429, 'Too many failed attempts. Try again in 15 minutes.');
    const raw = String(req.body?.code || '').trim();
    let good = false;
    const step = C.checkTotp(C.unseal(u.mfa.secret), raw, Date.now(), u.mfa.lastStep);
    // The database accepts each time step once, even if two requests race, so a captured code can't be replayed.
    if (step !== null && await U.consumeTotpStep(u.id, step)) { good = true; await U.clearMfaRequest(u.id); }
    else if (/^[a-f0-9]{5}-?[a-f0-9]{5}$/i.test(raw) && await U.consumeRecoveryCode(u.id, C.hashRecovery(raw))) {
      good = true; audit(req, 'recovery_code_used', { user: u.username });
    }
    if (!good) {
      noteFailure(u.username); audit(req, 'mfa_failed', { user: u.username });
      if (++s.tries >= 5) { SES.destroy(req.sessionToken); clearCookie(res); return fail(res, 401, 'Too many wrong codes. Sign in again.', { code: 'AUTH' }); }
      return fail(res, 401, 'That code is not right. Check the time on your phone and try the newest code.');
    }
    s.mfaDone = true;
    res.json(me(req, await advance(req, res)));
  }));

  // "Forgot password?" Nothing is verified here, and every caller gets the same answer.
  api.post('/forgot-password', ipLimit, ah(async (req, res) => {
    const name = U.normName(req.body?.username), lostMfa = req.body?.lostMfa === true;
    if (!U.validUsername(name)) return fail(res, 400, 'Enter your username.');
    res.json({ ok: true });                                  // answer first, so timing does not reveal who exists
    try {
      const u = await U.findByName(name);
      if (!u || u.disabled) return;
      const pw = await U.requestPasswordReset(u.id);
      const mfa = lostMfa && await U.requestMfaReset(u.id, false);
      if (!pw && !mfa) return;
      audit(req, 'reset_requested', { user: name, lostMfa });
      await notifyAdmin(`${name} asked for a password reset${lostMfa ? ' and says the authenticator is lost' : ''} (not verified).`);
    } catch (e) { console.error('Reset request failed:', e.message); }
  }));

  // "Lost your authenticator?" on the code screen: the password has already been checked.
  api.post('/lost-mfa', ipLimit, needSession, ah(async (req, res) => {
    const u = req.user;
    if (!u.mfa.enabled) return fail(res, 400, 'MFA is not set up for this account.');
    if (await U.requestMfaReset(u.id, true)) {
      audit(req, 'mfa_reset_requested', { user: u.username });
      notifyAdmin(`${u.username} asked for an MFA reset (password verified).`);
    }
    res.json({ ok: true });
  }));

  // Step: first-time enrolment (only when the account has no authenticator yet).
  api.post('/mfa/setup', needSession, ah(async (req, res) => {
    const u = req.user;
    if (u.mfa.enabled) return fail(res, 400, 'MFA is already set up. Ask an admin to reset it if you lost your device.');
    if (u.mustChangePassword) return fail(res, 400, 'Change your password first.');
    const secret = C.newTotpSecret();
    await U.setPendingSecret(u.id, C.seal(secret));
    const url = C.otpauthUrl(secret, u.username, ISSUER);
    res.json({ secret: secret.match(/.{1,4}/g).join(' '), qr: await QRCode.toDataURL(url, { margin: 1, width: 240 }) });
  }));
  api.post('/mfa/confirm', ipLimit, needSession, ah(async (req, res) => {
    const u = req.user;
    if (u.mfa.enabled || !u.mfa.pendingSecret) return fail(res, 400, 'Start setup first.');
    if (u.mustChangePassword) return fail(res, 400, 'Change your password first.');
    const step = C.checkTotp(C.unseal(u.mfa.pendingSecret), req.body?.code);
    if (step === null) { noteFailure(u.username); return fail(res, 401, 'That code is not right. Check the time on your phone and try the newest code.'); }
    const codes = C.newRecoveryCodes();
    if (!(await U.enableMfa(u.id, step, codes.map(C.hashRecovery)))) return fail(res, 400, 'Start setup first.');
    req.user = await U.findById(u.id);
    req.session.mfaDone = true;
    audit(req, 'mfa_enrolled', { user: u.username });
    // The recovery codes are shown exactly once. The browser shows them, then moves on.
    res.json({ ...me(req, await advance(req, res)), recoveryCodes: codes });
  }));

  // Change own password (forced on first login after an admin set a temporary one).
  api.post('/change-password', ipLimit, needSession, ah(async (req, res) => {
    const u = req.user, { currentPassword, newPassword } = req.body || {};
    if (u.mfa.enabled && !req.session.mfaDone) return fail(res, 403, 'Enter your authenticator code first.');
    if (typeof currentPassword !== 'string' || !(await C.verifyPassword(currentPassword, u.passwordHash))) {
      noteFailure(u.username); return fail(res, 401, 'Your current password is not right.');
    }
    const problem = C.passwordProblem(newPassword, u.username);
    if (problem) return fail(res, 400, problem);
    if (newPassword === currentPassword) return fail(res, 400, 'Choose a different password from the current one.');
    req.user = await U.updateUser(u.id, { passwordHash: await C.hashPassword(newPassword), mustChangePassword: false });
    audit(req, 'password_changed', { user: u.username });
    SES.destroyForUser(u.id, req.sessionToken);          // sign out every other device
    res.json(me(req, await advance(req, res)));
  }));

  // New recovery codes (needs a fresh authenticator code).
  api.post('/recovery-codes', ipLimit, requireAuthApi, ah(async (req, res) => {
    const u = req.user;
    const step = u.mfa.enabled ? C.checkTotp(C.unseal(u.mfa.secret), req.body?.code, Date.now(), u.mfa.lastStep) : null;
    if (step === null || !(await U.consumeTotpStep(u.id, step))) { noteFailure(u.username); return fail(res, 401, 'Enter the current 6-digit code from your authenticator app.'); }
    const codes = C.newRecoveryCodes();
    await U.replaceRecovery(u.id, codes.map(C.hashRecovery));
    audit(req, 'recovery_codes_regenerated', { user: u.username });
    res.json({ recoveryCodes: codes });
  }));

  /* --- admin: user management (RBAC: users:manage) --- */
  const admin = express.Router();
  admin.use(express.json({ limit: '10kb' }), noStore, requirePerm('users:manage'));
  const roleOk = r => Object.prototype.hasOwnProperty.call(ROLES, r);
  const target = ah(async (req, res, next) => {
    req.target = await U.findById(req.params.id);
    if (!req.target) return fail(res, 404, 'No such user.');
    if (isDev(req.target) && !isDev(req.user)) return fail(res, 403, 'Only the developer can change this account.');
    next();
  });

  admin.get('/users', ah(async (req, res) => res.json({ users: (await U.listUsers()).map(U.publicUser), roles: Object.keys(ROLES) })));

  admin.post('/users', ah(async (req, res) => {
    const username = U.normName(req.body?.username), role = req.body?.role || 'user';
    if (!U.validUsername(username)) return fail(res, 400, 'Username must be 3-32 characters: letters, numbers, dot, dash or underscore.');
    if (!roleOk(role)) return fail(res, 400, 'Unknown role.');
    if (isDev({ username }) && !isDev(req.user)) return fail(res, 403, 'That username is reserved.');
    const temp = req.body?.password || C.randomPassword();
    const problem = C.passwordProblem(temp, username);
    if (problem) return fail(res, 400, problem);
    const u = await U.addUser({ username, role, passwordHash: await C.hashPassword(temp), createdBy: req.user.username });
    if (!u) return fail(res, 409, 'That username is already taken.');
    audit(req, 'user_created', { by: req.user.username, user: username, role });
    res.status(201).json({ user: U.publicUser(u), temporaryPassword: temp });
  }));

  admin.patch('/users/:id', target, ah(async (req, res) => {
    let t = req.target;
    const { role, disabled } = req.body || {};
    if (role !== undefined && role !== t.role) {
      if (!roleOk(role)) return fail(res, 400, 'Unknown role.');
      if (t.id === req.user.id) return fail(res, 400, 'You cannot change your own role.');
      t = await U.setRole(t.id, role);                       // throws LastAdminError if this would remove the last admin
      audit(req, 'role_changed', { by: req.user.username, user: t.username, role });
      SES.destroyForUser(t.id);
    }
    if (disabled !== undefined && !!disabled !== !!t.disabled) {
      if (disabled && t.id === req.user.id) return fail(res, 400, 'You cannot disable yourself.');
      t = await U.setDisabled(t.id, !!disabled);
      audit(req, disabled ? 'user_disabled' : 'user_enabled', { by: req.user.username, user: t.username });
      if (disabled) SES.destroyForUser(t.id);
    }
    res.json({ user: U.publicUser(t) });
  }));

  admin.post('/users/:id/reset-password', target, ah(async (req, res) => {
    const t = req.target;
    if (t.id === req.user.id) return fail(res, 400, 'Use the Account page to change your own password.');
    const temp = req.body?.password || C.randomPassword();
    const problem = C.passwordProblem(temp, t.username);
    if (problem) return fail(res, 400, problem);
    await U.updateUser(t.id, { passwordHash: await C.hashPassword(temp), mustChangePassword: true });
    await U.startTempExpiry(t.id);
    await U.clearPasswordRequest(t.id);
    SES.destroyForUser(t.id); locks.delete(t.username);
    audit(req, 'password_reset', { by: req.user.username, user: t.username });
    res.json({ temporaryPassword: temp });
  }));

  admin.post('/users/:id/reset-mfa', target, ah(async (req, res) => {
    const t = req.target;
    if (t.id === req.user.id) return fail(res, 400, 'You cannot reset your own MFA. Ask another admin.');
    const upd = await U.updateUser(t.id, { mfa: U.EMPTY_MFA });
    await U.clearMfaRequest(t.id);
    SES.destroyForUser(t.id); locks.delete(t.username);
    audit(req, 'mfa_reset', { by: req.user.username, user: t.username });
    res.json({ user: U.publicUser(upd) });
  }));

  admin.post('/users/:id/dismiss-request', target, ah(async (req, res) => {
    await U.clearPasswordRequest(req.target.id); await U.clearMfaRequest(req.target.id);
    audit(req, 'reset_request_dismissed', { by: req.user.username, user: req.target.username });
    res.json({ ok: true });
  }));

  admin.delete('/users/:id', target, ah(async (req, res) => {
    const t = req.target;
    if (t.id === req.user.id) return fail(res, 400, 'You cannot delete yourself.');
    await U.removeUser(t.id);                                 // throws LastAdminError if t is the last active admin
    SES.destroyForUser(t.id);
    audit(req, 'user_deleted', { by: req.user.username, user: t.username });
    res.json({ ok: true });
  }));
  app.use('/api/auth', api);
  app.use('/api/admin', admin);
}

// Register LAST in server.js. Turns database / unexpected errors into clean JSON instead of a stack trace or a hung request.
export function authErrorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof U.LastAdminError) return fail(res, 400, err.message);
  console.error('Request failed:', err);
  const db = err && (err.code === 'ECONNREFUSED' || err.code === 'ETIMEDOUT' || /connect|timeout|terminated/i.test(err.message || ''));
  return fail(res, db ? 503 : 500, db ? 'The database is unavailable. Try again in a moment.' : 'Something went wrong on the server.');
}
