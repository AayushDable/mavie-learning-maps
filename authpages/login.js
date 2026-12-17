'use strict';
const card = $('#card');
const brand = () => h('div', { class: 'brand' }, '🧠 Mavie: Learning Maps');
const show = (...kids) => { card.replaceChildren(brand(), ...kids); const f = card.querySelector('input'); f && f.focus(); };

// The server tells us what is still needed; each answer comes back with the next step.
function route(res) {
  switch (res.next) {
    case 'done': location.href = './'; break;
    case 'mfa': stepMfa(); break;
    case 'change-password': stepChange(); break;
    case 'mfa-setup': stepSetup(); break;
    default: stepLogin();
  }
}

function stepLogin() {
  const user = h('input', { id: 'u', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true });
  const pass = h('input', { id: 'p', type: 'password', autocomplete: 'current-password', required: true });
  const err = h('div', { class: 'err', role: 'alert' });
  try { err.textContent = sessionStorage.getItem('authMsg') || ''; sessionStorage.removeItem('authMsg'); } catch {}
  const btn = h('button', { class: 'primary full', type: 'submit' }, 'Sign in');
  const form = h('form', { onsubmit: guarded(btn, err, async () => route(await api('POST', 'api/auth/login', { username: user.value, password: pass.value }))) },
    h('label', { for: 'u' }, 'Username'), user, h('label', { for: 'p' }, 'Password'), pass, err, btn,
    h('button', { class: 'link', type: 'button', onclick: stepForgot }, 'Forgot password?'),
    h('p', { class: 'note' }, 'Accounts are created by an administrator. Ask yours if you need one.'));
  show(h('h1', {}, 'Sign in'), form);
}

function sent(text) {
  show(h('h1', {}, 'Request sent'), h('p', {}, text),
    h('button', { class: 'primary full', type: 'button', onclick: signOut }, 'Back to sign in'));
}

function stepForgot() {
  const user = h('input', { id: 'fu', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true });
  const lost = h('input', { id: 'fm', type: 'checkbox', style: 'width:auto' });
  const err = h('div', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'primary full', type: 'submit' }, 'Ask for a reset');
  const form = h('form', { onsubmit: guarded(btn, err, async () => {
    await api('POST', 'api/auth/forgot-password', { username: user.value, lostMfa: lost.checked });
    sent('If that account exists, the administrator has been notified and will contact you.');
  }) },
    h('label', { for: 'fu' }, 'Username'), user,
    h('label', { for: 'fm', style: 'display:flex;gap:8px;align-items:center' }, lost, 'I have also lost my authenticator'),
    err, btn,
    h('button', { class: 'link', type: 'button', onclick: stepLogin }, 'Back to sign in'));
  show(h('h1', {}, 'Forgot password'), h('p', {}, 'Your administrator will reset it for you.'), form);
}

function stepMfa() {
  const code = h('input', { id: 'c', class: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 11, placeholder: '000000', required: true });
  const err = h('div', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'primary full', type: 'submit' }, 'Verify');
  const form = h('form', { onsubmit: guarded(btn, err, async () => route(await api('POST', 'api/auth/mfa/verify', { code: code.value }))) },
    code, err, btn,
    h('p', { class: 'note' }, 'Lost your phone? Type one of your recovery codes here instead (format xxxxx-xxxxx). Each works once.'),
    h('button', { class: 'link', type: 'button', onclick: guarded(btn, err, async () => {
      await api('POST', 'api/auth/lost-mfa');
      sent('The administrator has been notified and will contact you.');
    }) }, 'Lost your authenticator and recovery codes?'),
    h('button', { class: 'link', type: 'button', onclick: signOut }, '← Use a different account'));
  show(h('h1', {}, 'Two-step verification'), h('p', {}, 'Open your authenticator app and enter the 6-digit code for Mavie Learning Maps.'), form);
}

function stepChange() {
  const cur = h('input', { id: 'cp', type: 'password', autocomplete: 'current-password', required: true });
  const nw = h('input', { id: 'np', type: 'password', autocomplete: 'new-password', required: true, minlength: 10 });
  const nw2 = h('input', { id: 'np2', type: 'password', autocomplete: 'new-password', required: true });
  const err = h('div', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'primary full', type: 'submit' }, 'Save password');
  const form = h('form', { onsubmit: guarded(btn, err, async () => {
    if (nw.value !== nw2.value) throw new Error('The two new passwords do not match.');
    route(await api('POST', 'api/auth/change-password', { currentPassword: cur.value, newPassword: nw.value }));
  }) },
    h('label', { for: 'cp' }, 'Temporary password'), cur,
    h('label', { for: 'np' }, 'New password (at least 10 characters)'), nw,
    h('label', { for: 'np2' }, 'Repeat new password'), nw2, err, btn);
  show(h('h1', {}, 'Choose a new password'), h('p', {}, 'Your administrator gave you a temporary password. Pick your own before continuing.'), form);
}

async function stepSetup() {
  const err = h('div', { class: 'err', role: 'alert' });
  show(h('h1', {}, 'Set up your authenticator'), h('p', {}, 'Preparing…'));
  let s;
  try { s = await api('POST', 'api/auth/mfa/setup'); } catch (e) { if (e.code === 'AUTH') return backToSignIn(e.message); return show(h('h1', {}, 'Set up your authenticator'), h('div', { class: 'err' }, e.message)); }
  const code = h('input', { id: 'c', class: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 7, placeholder: '000000', required: true });
  const btn = h('button', { class: 'primary full', type: 'submit' }, 'Turn on two-step verification');
  const form = h('form', { onsubmit: guarded(btn, err, async () => {
    const res = await api('POST', 'api/auth/mfa/confirm', { code: code.value });
    stepRecovery(res.recoveryCodes);
  }) },
    h('label', { for: 'c' }, '3. Enter the 6-digit code it shows'), code, err, btn);
  show(h('h1', {}, 'Set up your authenticator'),
    h('p', {}, '1. Install an authenticator app (Google Authenticator, Microsoft Authenticator, Authy, 1Password…).'),
    h('p', {}, '2. In the app, add an account and scan this code:'),
    h('img', { class: 'qr', src: s.qr, alt: 'QR code for your authenticator app' }),
    h('p', { class: 'note' }, 'Can’t scan? Enter this key by hand (time-based):'), h('div', { class: 'secret' }, s.secret),
    form);
}

function stepRecovery(codes) {
  const saved = h('input', { type: 'checkbox', id: 'sv' });
  const go = h('button', { class: 'primary full', disabled: true, onclick: () => { location.href = './'; } }, 'Continue to Mavie Learning Maps');
  saved.addEventListener('change', () => { go.disabled = !saved.checked; });
  const copy = h('button', { type: 'button', onclick: async e => { try { await navigator.clipboard.writeText(codes.join('\n')); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Select and copy them by hand'; } } }, 'Copy codes');
  show(h('h1', {}, 'Save your recovery codes'),
    h('p', {}, 'If you lose your phone, each of these codes lets you sign in once. They are shown only now. Store them somewhere safe, like a password manager.'),
    h('div', { class: 'codes' }, codes.map(c => h('span', {}, c))), copy,
    h('label', { style: 'display:flex;gap:8px;align-items:center;color:var(--text)', for: 'sv' }, saved, 'I have saved these codes'), go);
}

(async () => {
  try { route(await api('GET', 'api/auth/me')); } catch { stepLogin(); }
})();
