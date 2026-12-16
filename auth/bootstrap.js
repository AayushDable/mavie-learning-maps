// First start: if there are no users yet, create the first admin so someone can log in and create everyone else.
//   ADMIN_USERNAME + ADMIN_PASSWORD in .env  -> created automatically on first start (change the password at first login)
//   or run:  npm run create-admin            -> interactive, also resets a forgotten admin password / MFA
import * as U from './store.js';
import * as C from './crypto.js';

export async function bootstrapAdmin() {
  if (await U.countUsers()) return;
  const name = U.normName(process.env.ADMIN_USERNAME), pw = process.env.ADMIN_PASSWORD;
  if (name && pw) {
    const problem = !U.validUsername(name) ? 'ADMIN_USERNAME must be 3-32 chars (a-z, 0-9, . _ -)' : C.passwordProblem(pw, name);
    if (problem) { console.error('Cannot create first admin: ' + problem); return; }
    await U.addUser({ username: name, role: 'admin', passwordHash: await C.hashPassword(pw), createdBy: 'bootstrap' });
    console.log(`Created first admin "${name}". You will be asked to change the password and set up MFA at first login.`);
    console.log('Remove ADMIN_PASSWORD from .env now.');
  } else {
    console.log('\nNo users exist yet, so nobody can sign in. Create the first admin with:  npm run create-admin\n');
  }
}
