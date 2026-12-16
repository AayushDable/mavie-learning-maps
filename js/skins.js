/* skins.js — visual style switcher (independent of the light/dark toggle, data-theme).
   Skins are auto-discovered: any file named css/skin-<id>.css is a selectable style.
   To add one, just drop the file into css/ (optional: put the text  @label My Name  in a comment at the top of the css file). No code change.
   The server lists them at /api/skins. The saved choice is applied immediately from localStorage (no flash),
   then validated against the live list. Load in <head>. */
(function () {
  'use strict';
  var KEY = 'learnmap.skin';
  var SKINS = [{ id: 'default', label: 'Default' }];
  var root = document.documentElement;
  var link = null;

  function safe(id) { return /^[a-z0-9_-]+$/i.test(id || ''); }
  function read() {
    try { return localStorage.getItem(KEY) || 'default'; } catch (e) { return 'default'; }
  }
  function known(id) { return SKINS.some(function (s) { return s.id === id; }); }
  function label(id) {
    for (var i = 0; i < SKINS.length; i++) if (SKINS[i].id === id) return SKINS[i].label;
    return id;
  }
  function paintButton() {
    var b = document.getElementById('bSkin');
    if (b) b.textContent = '🎨 Style: ' + label(root.getAttribute('data-skin') || 'default');
  }

  /* swap the stylesheet; the old one is removed only once the new one has loaded, so there is no unstyled flash */
  function setSheet(id) {
    var old = link;
    if (id === 'default' || !safe(id)) { if (old) old.remove(); link = null; return; }
    var l = document.createElement('link');
    l.rel = 'stylesheet';
    l.id = 'skinSheet';
    l.href = 'css/skin-' + id + '.css';
    var done = function () { if (old && old !== l) old.remove(); };
    l.addEventListener('load', done);
    l.addEventListener('error', done);
    if (old) old.removeAttribute('id');
    document.head.appendChild(l);
    link = l;
  }

  function apply(id, persist) {
    if (!safe(id)) id = 'default';
    root.setAttribute('data-skin', id);
    setSheet(id);
    if (persist !== false) { try { localStorage.setItem(KEY, id); } catch (e) {} }
    paintButton();
  }

  function next() {
    var cur = root.getAttribute('data-skin') || 'default', i = 0;
    for (var k = 0; k < SKINS.length; k++) if (SKINS[k].id === cur) i = k;
    apply(SKINS[(i + 1) % SKINS.length].id);
  }

  // apply the saved skin right away (script runs in <head>); the list is checked when it arrives
  apply(read(), false);

  function refreshList() {
    return fetch(new URL('api/skins', document.baseURI).href, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : { skins: [] }; })
      .then(function (d) {
        var found = (d.skins || []).filter(function (s) { return s && safe(s.id); });
        SKINS = [{ id: 'default', label: 'Default' }].concat(found.map(function (s) { return { id: s.id, label: s.label || s.id }; }));
        // the saved skin was deleted from css/: fall back quietly
        if (!known(root.getAttribute('data-skin') || 'default')) apply('default');
        else paintButton();
        window.LearnMapSkins.list = SKINS;
      })
      .catch(function () { /* offline / static hosting: keep whatever is applied */ });
  }

  function addButton() {
    if (document.getElementById('bSkin')) return;
    var menu = document.getElementById('moreMenu');
    if (!menu) return;
    var b = document.createElement('button');
    b.id = 'bSkin';
    b.type = 'button';
    b.title = 'Switch visual style';
    b.addEventListener('click', function (e) { e.stopPropagation(); next(); });
    var anchor = document.getElementById('bSet');          // put it just above Preferences
    if (anchor) anchor.parentNode.insertBefore(b, anchor);
    else menu.appendChild(b);
    paintButton();
  }

  window.LearnMapSkins = { apply: apply, next: next, list: SKINS, refresh: refreshList };
  refreshList();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton);
  else addButton();
})();
