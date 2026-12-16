# Login, roles and MFA

## First run
1. `npm install`
2. Point the app at your Postgres in `.env` (see `.env.example`):
   `DATABASE_URL=postgres://USER:PASSWORD@HOST:5432/percona`, and set a long random `APP_SECRET`.
   The tables (`app_users`, `app_audit_log`) are created automatically on first start. The database user needs CREATE rights once; or run `db/schema.sql` yourself and give the app user only SELECT/INSERT/UPDATE/DELETE.
3. Create the first admin, either way:
   - `npm run create-admin` (asks for a username and temporary password; leave the password blank to generate one), or
   - put `ADMIN_USERNAME` and `ADMIN_PASSWORD` in `.env` and start the server. It creates that admin once, when no users exist. Remove `ADMIN_PASSWORD` afterwards.
4. `npm start`, open the site, sign in. You are asked to **choose a new password**, then to **scan a QR code with an authenticator app**, then shown 8 **recovery codes** (save them).

See `.env.example` for all the new settings.

## How accounts work
- There is no sign-up page. Only an admin creates accounts (menu → **Manage users**, or `/admin`).
- The admin gets a temporary password (generated, or typed in) and passes it to the person. At first sign-in that person must change it and set up their authenticator.
- Every sign-in is password + 6-digit code. Recovery codes work once each, if the phone is lost.

## Roles (RBAC)
| Role | Can |
|---|---|
| `user` (basic) | use the app (chat, lessons, speech, search, images), manage own password and recovery codes |
| `admin` | everything a user can, plus create / disable / delete accounts, change roles, reset passwords and MFA |

Roles map to permissions at the top of `auth/routes.js` (`ROLES`). Add a role by adding one line there. Server routes are protected with `requirePerm('...')`; the browser menu only hides things, the server is what enforces them.

Guard rails: you cannot delete, disable or demote yourself, and the last active admin cannot be removed. If every admin is locked out, run `npm run create-admin <username>` on the server: it makes that account an admin again with a new temporary password and MFA cleared.

## Where data lives
- **PostgreSQL** (your `percona` database): `app_users` (username, role, scrypt password hash, MFA state) and `app_audit_log` (sign-ins, failures, every admin action). Percona's encryption at rest is transparent to the app.
- MFA secrets are *also* encrypted by the app (AES-256-GCM) before they reach the database, so a SQL dump, backup or DBA can't read them. The key is `APP_SECRET` in `.env`, **not** in the database. Back it up separately: lose it and every user must re-enrol MFA. (If `APP_SECRET` is unset, a key file is created at `data/secret.key` instead. Use `APP_SECRET` in production.)
- Sessions and login-lockout counters are held in server memory, so a restart signs everyone out. Run a single server instance.
- Coming from the earlier file-based version? `npm run import-users` copies `data/users.json` into Postgres (keep the same key).
- Connect over TLS if the database is not on the same machine: add `?sslmode=require` to `DATABASE_URL`.

## Security notes
- Passwords: scrypt, 10+ characters. Sessions: random token in an HttpOnly, SameSite=Strict cookie (Secure over HTTPS), kept server-side, 12 h idle / 7 days max.
- Each authenticator code and recovery code is accepted once. This is enforced by the database, so it holds even if two requests arrive at the same instant. The "last active admin" rule is enforced the same way.
- 5 wrong passwords/codes lock the account for 15 min. Logins are rate-limited per IP.
- Query the audit trail with e.g. `SELECT at, ip, event, detail FROM app_audit_log ORDER BY at DESC LIMIT 50;`
- The AI/speech/search/image endpoints require a signed-in user, so strangers can't spend your API keys.
- Open CORS was removed (the page and API share one origin).
- Use HTTPS in production (set `TRUST_PROXY=1` behind a proxy). Without it, passwords cross the network in clear text.
- Each user's saved maps/settings in the browser are kept separate (localStorage is prefixed by user id). Maps saved before logins existed are carried over to the first admin. Maps are still stored in the browser, not on the server.

## Reset requests
- **Forgot password?** on the sign-in page (with an optional "lost authenticator" tick), or **Lost your authenticator and recovery codes?** on the code screen.
- You get an ntfy alert (set `NTFY_URL`) and a tag in Manage users. Confirm it is really them, then use **Reset password** and/or **Reset MFA**. A request changes nothing by itself.
