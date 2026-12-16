// npm run create-admin            -> prompts for username + password
// Creates an admin, or if the username exists: makes it an admin again, sets a new temporary password,
// clears MFA and enables the account. Use it if every admin is locked out.
import 'dotenv/config';
import readline from 'readline';
import * as U from '../auth/store.js';
import * as C from '../auth/crypto.js';

function ask(q, hidden = false) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) { rl._writeToOutput = s => { if (s.includes(q)) rl.output.write(s); }; }
    rl.question(q, a => { rl.close(); if (hidden) console.log(); resolve(a.trim()); });
  });
}
const name = U.normName(process.argv[2] || await ask('Admin username: '));
if (!U.validUsername(name)) { console.error('Username must be 3-32 chars: a-z 0-9 . _ -'); process.exit(1); }
let pw = process.env.ADMIN_PASSWORD || await ask('Temporary password (min 10 chars, blank = generate one): ', true);
const generated = !pw; if (generated) pw = C.randomPassword();
const problem = C.passwordProblem(pw, name);
if (problem) { console.error(problem); process.exit(1); }
const hash = await C.hashPassword(pw);
await U.initDb();
const u = await U.findByName(name);
if (u) await U.resetAsAdmin(u.id, hash);
else await U.addUser({ username: name, role: 'admin', passwordHash: hash, createdBy: 'cli' });
console.log(`${u ? 'Reset' : 'Created'} admin "${name}".` + (generated ? `\nTemporary password: ${pw}` : ''));
console.log('They must change the password and set up an authenticator at next login.');
await U.pool.end();
