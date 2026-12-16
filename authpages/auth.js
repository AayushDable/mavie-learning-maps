// Shared by login / admin / account pages.
'use strict';
const $ = s => document.querySelector(s);
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return e;
}
// Same theme the app uses (it stores it in localStorage as mm.cfg), else the OS setting.
try {
  const t = JSON.parse(localStorage.getItem('mm.cfg') || '{}').theme;
  document.documentElement.dataset.theme = t || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
} catch {}

async function api(method, url, body) {
  let r;
  try {
    r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  } catch { throw Object.assign(new Error('Cannot reach the server.'), { status: 0 }); }
  let data = {}; try { data = await r.json(); } catch {}
  if (!r.ok) throw Object.assign(new Error(data.error?.message || 'Something went wrong.'), { status: r.status, code: data.code });
  return data;
}
// Run an async click handler with the button disabled and errors shown in `errEl`.
function guarded(btn, errEl, fn) {
  return async e => {
    e && e.preventDefault();
    errEl.textContent = ''; btn.disabled = true;
    try { await fn(); } catch (err) { errEl.textContent = err.message; if (err.status === 401 && err.code === 'AUTH' && location.pathname !== '/login') location.href = '/login';
      else if (err.status === 401 && err.code === 'AUTH') backToSignIn(err.message); }
    finally { btn.disabled = false; }
  };
}
// The half-finished sign-in ended: reload the sign-in form and say why.
function backToSignIn(message) {
  try { sessionStorage.setItem('authMsg', message === 'Please sign in.' ? 'Your session timed out. Sign in again.' : message); } catch {}
  location.href = '/login';
}
async function signOut() { try { await api('POST', '/api/auth/logout'); } catch {} location.href = '/login'; }
