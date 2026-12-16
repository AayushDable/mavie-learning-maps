// Guards the add-on contract in ADDONS.md. If this fails, private add-ons would break.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { loadAddons } from '../addons-loader.js';

const quiet = { log() {}, warn() {} };
const owner = { username: 'boss' }, other = { username: 'guest' };
const page = '<head></head><body></body>';

async function setup(files) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'addons-'));
  for (const [name, body] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await fs.writeFile(path.join(dir, name), body);
  }
  return loadAddons(dir, { isOwner: u => u.username === 'boss', log: quiet });
}

test('with no add-ons nothing changes', async () => {
  const a = await loadAddons('/does/not/exist', { log: quiet });
  const m = [{ role: 'system', content: 'hi' }];
  assert.equal(a.inject(page, owner), page);
  assert.equal(a.chatMessages(m, owner), m);
});

test('an add-on reaches the owner only', async () => {
  const a = await setup({
    'x/package.json': '{"type":"module"}',
    'x/addon.js': "export default { api: 1, scripts: ['c.js'], styles: ['s.css'], chatNote: u => 'note for ' + u.username };",
    'x/c.js': '', 'x/s.css': ''
  });
  assert.match(a.inject(page, owner), /addons\/x\/s\.css.*addons\/x\/c\.js/);
  assert.equal(a.inject(page, other), page);
  assert.ok(a.file('x', 'c.js', owner));
  assert.equal(a.file('x', 'c.js', other), null);
  assert.equal(a.file('x', 'addon.js', owner), null);
  assert.equal(a.chatMessages([{ role: 'system', content: 'base' }], owner)[0].content, 'base\n\nnote for boss');
  assert.equal(a.chatMessages([{ role: 'user', content: 'q' }], other).length, 1);
});

test('a broken or outdated add-on is skipped', async () => {
  const a = await setup({
    'bad/package.json': '{"type":"module"}', 'bad/addon.js': 'export default {',
    'old/package.json': '{"type":"module"}', 'old/addon.js': 'export default { api: 0 };'
  });
  assert.equal(a.inject(page, owner), page);
});

test('the browser hooks still exist', async () => {
  const src = await fs.readFile(new URL('../js/quick-chat.js', import.meta.url), 'utf8');
  for (const hook of ['window.Mavie=', 'api:1', 'setDizzyLines(', 'art:', 'addFace:', 'react:', 'artPoint:', 'onGrab(']) assert.ok(src.includes(hook), hook);
  // add-on faces reuse these layers of the artwork
  const art = await fs.readFile(new URL('../js/mavie-art.js', import.meta.url), 'utf8');
  for (const layer of ['ex m-cat', 'ex e-laugh', 'xBlush', 'b-cheer', 'cvEL', 'cvER', 'cvM', 'cvBL', 'cvBR']) assert.ok(art.includes(layer), layer);
});
