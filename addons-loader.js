// Loads optional add-ons from a folder (default: ./addons). The contract is described in ADDONS.md; keep it backward compatible.
// Node built-ins only. A missing or broken add-on is reported and skipped, it never stops the app.
import fs from 'fs/promises';
import path from 'path';
import { pathToFileURL } from 'url';

export const ADDON_API = 1;
const SAFE = /^[a-z0-9][a-z0-9._-]*$/i;

export async function loadAddons(dir, { isOwner = () => false, log = console } = {}) {
  const list = [];
  let entries = [];
  try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch {}
  for (const e of entries.filter(e => (e.isDirectory() || e.isSymbolicLink()) && SAFE.test(e.name)).sort((a, b) => a.name.localeCompare(b.name))) {
    const root = path.resolve(dir, e.name);
    try {
      const a = (await import(pathToFileURL(path.join(root, 'addon.js')))).default;
      if (a?.api !== ADDON_API) { log.warn(`Add-on "${e.name}" skipped: it needs add-on API ${a?.api}, this app has ${ADDON_API}.`); continue; }
      const scripts = a.scripts || [], styles = a.styles || [];
      for (const f of [...scripts, ...styles]) {
        if (!SAFE.test(f)) throw new Error(`bad file name "${f}"`);
        await fs.access(path.join(root, f));
      }
      list.push({ name: e.name, root, scripts, styles, appliesTo: a.appliesTo, chatNote: a.chatNote });
      log.log(`Add-on loaded: ${e.name}`);
    } catch (err) { log.warn(`Add-on "${e.name}" skipped: ${err.message}`); }
  }

  // an add-on with no appliesTo is for the owner only, so forgetting it never exposes anything
  const active = user => list.filter(a => {
    try { return !!user && !!(a.appliesTo ? a.appliesTo(user, { isOwner: isOwner(user) }) : isOwner(user)); }
    catch (err) { log.warn(`Add-on "${a.name}": ${err.message}`); return false; }
  });

  return {
    inject(html, user) {
      const on = active(user);
      const css = on.flatMap(a => a.styles.map(f => `<link rel="stylesheet" href="addons/${a.name}/${f}">`)).join('');
      const js = on.flatMap(a => a.scripts.map(f => `<script src="addons/${a.name}/${f}"></script>`)).join('');
      return html.replace('</head>', () => css + '</head>').replace('</body>', () => js + '</body>');
    },
    file(name, file, user) {
      const a = active(user).find(a => a.name === name);
      return a && [...a.scripts, ...a.styles].includes(file) ? path.join(a.root, file) : null;
    },
    // Notes are joined onto the first system message, because some models ignore or underweight a second one.
    chatMessages(messages, user) {
      if (!Array.isArray(messages)) return messages;
      const note = active(user).map(a => {
        try { return a.chatNote?.(user) || ''; } catch (err) { log.warn(`Add-on "${a.name}": ${err.message}`); return ''; }
      }).filter(Boolean).join('\n\n');
      if (!note) return messages;
      const i = messages.findIndex(x => x?.role === 'system' && typeof x.content === 'string');
      return i < 0 ? [{ role: 'system', content: note }, ...messages]
        : messages.map((x, n) => (n === i ? { ...x, content: x.content + '\n\n' + note } : x));
    }
  };
}
