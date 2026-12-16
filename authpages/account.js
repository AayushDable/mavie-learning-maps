'use strict';
const card = $('#card');

function passwordForm() {
  const cur = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const nw = h('input', { type: 'password', autocomplete: 'new-password', required: true });
  const nw2 = h('input', { type: 'password', autocomplete: 'new-password', required: true });
  const err = h('div', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'primary', type: 'submit' }, 'Change password');
  return h('form', { class: 'box', onsubmit: guarded(btn, err, async () => {
    if (nw.value !== nw2.value) throw new Error('The two new passwords do not match.');
    await api('POST', '/api/auth/change-password', { currentPassword: cur.value, newPassword: nw.value });
    err.textContent = ''; err.className = 'err ok'; err.textContent = 'Password changed. Your other devices were signed out.';
    cur.value = nw.value = nw2.value = '';
  }) },
    h('h2', {}, 'Change password'),
    h('label', {}, 'Current password'), cur, h('label', {}, 'New password (at least 10 characters)'), nw, h('label', {}, 'Repeat new password'), nw2,
    err, h('div', { style: 'margin-top:14px' }, btn));
}

function recoveryForm() {
  const code = h('input', { class: 'code', inputmode: 'numeric', maxlength: 7, placeholder: '000000', autocomplete: 'one-time-code', required: true });
  const err = h('div', { class: 'err', role: 'alert' });
  const out = h('div');
  const btn = h('button', { type: 'submit' }, 'Generate new recovery codes');
  return h('form', { class: 'box', onsubmit: guarded(btn, err, async () => {
    const r = await api('POST', '/api/auth/recovery-codes', { code: code.value });
    code.value = '';
    out.replaceChildren(h('p', {}, 'Your old codes no longer work. Save these now, they are shown once:'), h('div', { class: 'codes' }, r.recoveryCodes.map(c => h('span', {}, c))));
  }) },
    h('h2', {}, 'Recovery codes'),
    h('p', { class: 'note' }, 'Enter the current code from your authenticator app to replace your recovery codes with a fresh set.'),
    code, err, h('div', { style: 'margin-top:12px' }, btn), out);
}

(async () => {
  let me;
  try { me = await api('GET', '/api/auth/me'); } catch { location.href = '/login'; return; }
  const u = me.user;
  card.replaceChildren(
    h('header', { class: 'bar' }, h('h1', {}, 'My account'),
      h('a', { href: '/' }, h('button', { type: 'button' }, '← Back to the app')),
      u.role === 'admin' ? h('a', { href: '/admin' }, h('button', { type: 'button' }, 'Users')) : null,
      h('button', { type: 'button', onclick: signOut }, 'Sign out')),
    h('p', {}, 'Signed in as ', h('b', {}, u.username), ' · ', h('span', { class: 'pill ' + (u.role === 'admin' ? 'admin' : '') }, u.role === 'user' ? 'basic' : u.role),
      ' · two-step verification ', h('span', { class: 'pill ' + (u.mfaEnabled ? 'good' : 'warn') }, u.mfaEnabled ? 'on' : 'off')),
    passwordForm(), u.mfaEnabled ? recoveryForm() : null,
    h('p', { class: 'note' }, 'Lost your phone and your recovery codes? Ask an administrator to reset your two-step verification.'));
})();
