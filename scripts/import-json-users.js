// One-time: copy users from the earlier file-based version (data/users.json) into Postgres.
//   npm run import-users [path/to/users.json]
// Password hashes and encrypted MFA secrets are copied as-is, so you MUST keep using the same APP_SECRET / data/secret.key.
import 'dotenv/config';
import fs from 'fs';
import * as U from '../auth/store.js';

const file = process.argv[2] || 'data/users.json';
const { users = [] } = JSON.parse(fs.readFileSync(file, 'utf8'));
await U.initDb();
let n = 0;
for (const u of users) {
  const r = await U.pool.query(
    `INSERT INTO app_users (id, username, role, password_hash, must_change_password, disabled, mfa, created_at, created_by, last_login_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (username) DO NOTHING`,
    [u.id, u.username, u.role, u.passwordHash, !!u.mustChangePassword, !!u.disabled, u.mfa, u.createdAt, u.createdBy, u.lastLoginAt]);
  n += r.rowCount;
}
console.log(`Imported ${n} of ${users.length} users (existing usernames were skipped).`);
await U.pool.end();
