'use strict';
const card = $('#card');
let me = null, roles = ['user', 'admin'], users = [], notice = null;

const fmtDate = s => s ? new Date(s).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'never';

async function load() {
  const [m, l] = await Promise.all([api('GET', '/api/auth/me'), api('GET', '/api/admin/users')]);
  me = m.user; users = l.users; roles = l.roles; draw();
}

function tempPasswordBox(title, pw) {
  return h('div', { class: 'box', role: 'status' },
    h('h2', {}, title),
    h('div', { class: 'pw' }, pw),
    h('p', { class: 'note' }, 'Shown only once and expires in 72 hours. Send it to the person over a private channel. They must change it, and set up their authenticator app, the first time they sign in.'),
    h('button', { onclick: () => { notice = null; draw(); } }, 'Done'));
}

function createForm() {
  const name = h('input', { id: 'nn', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', required: true, placeholder: 'e.g. maria' });
  const role = h('select', { id: 'nr' }, roles.map(r => h('option', { value: r }, r === 'admin' ? 'admin (full access + manage users)' : r === 'user' ? 'user (basic)' : r)));
  role.value = 'user';
  const pw = h('input', { id: 'np', autocomplete: 'off', placeholder: 'leave empty to generate' });
  const err = h('div', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'primary', type: 'submit' }, 'Create account');
  return h('form', { class: 'box', onsubmit: guarded(btn, err, async () => {
    const r = await api('POST', '/api/admin/users', { username: name.value, role: role.value, password: pw.value || undefined });
    notice = tempPasswordBox(`Account “${r.user.username}” created. Temporary password:`, r.temporaryPassword);
    await load();
  }) },
    h('h2', {}, 'Create an account'),
    h('div', { class: 'grid' },
      h('div', {}, h('label', { for: 'nn', style: 'margin-top:0' }, 'Username'), name),
      h('div', {}, h('label', { for: 'nr', style: 'margin-top:0' }, 'Role'), role),
      h('div', {}, h('label', { for: 'np', style: 'margin-top:0' }, 'Temporary password'), pw),
      btn), err);
}

function act(label, fn, cls = '') {
  const b = h('button', { class: cls, type: 'button' }, label);
  b.addEventListener('click', async () => {
    b.disabled = true;
    try { await fn(); } catch (e) { alert(e.message); }
    finally { b.disabled = false; }
  });
  return b;
}

function row(u) {
  const self = u.id === me.id, path = '/api/admin/users/' + u.id;
  const buttons = [];
  if (!self) {
    buttons.push(act(u.role === 'admin' ? 'Make basic' : 'Make admin', async () => {
      const to = u.role === 'admin' ? 'user' : 'admin';
      if (!confirm(`Change ${u.username} to ${to}? They will be signed out.`)) return;
      await api('PATCH', path, { role: to }); await load();
    }));
    buttons.push(act('Reset password', async () => {
      if (!confirm(`Reset the password for ${u.username}? They will be signed out and must pick a new one.`)) return;
      const r = await api('POST', path + '/reset-password', {});
      notice = tempPasswordBox(`New temporary password for “${u.username}”:`, r.temporaryPassword); await load();
    }));
    if (u.mfaEnabled) buttons.push(act('Reset MFA', async () => {
      if (!confirm(`Remove ${u.username}'s authenticator? They will set up a new one at next sign-in.`)) return;
      await api('POST', path + '/reset-mfa', {}); await load();
    }));
    if (u.resetPassword || u.resetMfa) buttons.push(act('Dismiss request', async () => {
      await api('POST', path + '/dismiss-request', {}); await load();
    }));
    buttons.push(act(u.disabled ? 'Enable' : 'Disable', async () => {
      if (!u.disabled && !confirm(`Disable ${u.username}? They will be signed out and cannot sign in.`)) return;
      await api('PATCH', path, { disabled: !u.disabled }); await load();
    }));
    buttons.push(act('Delete', async () => {
      if (!confirm(`Permanently delete ${u.username}? This cannot be undone.`)) return;
      await api('DELETE', path); await load();
    }, 'danger'));
  }
  return h('tr', {},
    h('td', {}, h('b', {}, u.username), self ? h('span', { class: 'note' }, ' (you)') : ''),
    h('td', {}, h('span', { class: 'pill ' + (u.role === 'admin' ? 'admin' : '') }, u.role === 'user' ? 'basic' : u.role)),
    h('td', {}, u.disabled ? h('span', { class: 'pill off' }, 'disabled')
      : u.tempExpired ? h('span', { class: 'pill off' }, 'temp password expired')
      : u.mustChangePassword ? h('span', { class: 'pill warn' }, 'awaiting first sign-in')
      : h('span', { class: 'pill good' }, 'active'),
      u.resetPassword && h('span', { class: 'pill warn' }, 'wants password reset'),
      u.resetMfa && h('span', { class: 'pill warn' }, u.resetMfaVerified ? 'wants MFA reset (password ok)' : 'says MFA lost')),
    h('td', {}, u.mfaEnabled ? h('span', { class: 'pill good' }, 'on') : h('span', { class: 'pill warn' }, 'not set up')),
    h('td', {}, fmtDate(u.lastLoginAt)),
    h('td', { class: 'acts' }, buttons));
}

function draw() {
  card.replaceChildren(
    h('header', { class: 'bar' },
      h('h1', {}, 'Users'),
      h('a', { href: '/' }, h('button', { type: 'button' }, '← Back to the app')),
      h('a', { href: '/account' }, h('button', { type: 'button' }, 'My account')),
      h('button', { type: 'button', onclick: signOut }, 'Sign out')),
    notice, createForm(),
    h('div', { class: 'tablewrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['User', 'Role', 'Status', 'MFA', 'Last sign-in', ''].map(t => h('th', {}, t)))),
      h('tbody', {}, users.map(row)))));
}

load().catch(e => { if (e.status === 401 || e.status === 403) location.href = '/login'; else card.textContent = e.message; });
