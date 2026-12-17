import 'dotenv/config'; // must be first: the auth modules read process.env when they load
import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs/promises';
import { fileURLToPath } from 'url';
import dns from 'dns/promises';
import net from 'net';
import { mountAuth, authErrorHandler, requireAuthPage, requirePerm } from './auth/routes.js';
import { initDb } from './auth/store.js';
import { isDev } from './auth/dev.js';
import { bootstrapAdmin } from './auth/bootstrap.js';
import { loadAddons } from './addons-loader.js';
import { sendPublicError, pipeSafeSSE } from './safe-errors.js';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;
// Optional private extras, see ADDONS.md. With no add-on folder the app behaves as normal.
const addons = await loadAddons(process.env.ADDONS_DIR || path.join(__dirname, 'addons'), { isOwner: isDev });

// Behind a reverse proxy (nginx, Render, Railway...) set TRUST_PROXY=1 so client IPs (rate limits) and https detection are right.
if (process.env.TRUST_PROXY) app.set('trust proxy', /^\d+$/.test(process.env.TRUST_PROXY) ? Number(process.env.TRUST_PROXY) : process.env.TRUST_PROXY);

// Login, MFA, admin user management. Mounted first: it also loads the session on every request.
// (cors() was removed: the page and the API share one origin, and an open CORS policy has no place next to cookie logins.)
mountAuth(app);

// Everything that spends your API keys needs a signed-in user with the 'app:use' permission.
app.use(['/api/chat', '/api/tts', '/api/exa', '/api/image', '/api/skins'], requirePerm('app:use'));
app.use(express.json({ limit: '15mb' }));

// Serve ONLY the frontend: the page plus the css/ and js/ folders. Never serve the whole folder: it holds .env (API keys) and server.js.
// The page is served with the signed-in user's id/name/role in <meta> tags (used to keep each user's saved maps separate and to show the right menu items).
app.get('/', requireAuthPage, async (req, res) => {
  const u = req.user, legacy = ['bootstrap', 'cli'].includes(u.createdBy) ? '1' : '0';
  const metas = `<meta name="mm-user" content="${u.id}"><meta name="mm-name" content="${u.username}"><meta name="mm-role" content="${u.role}"><meta name="mm-legacy" content="${legacy}">`;
  const html = (await fs.readFile(path.join(__dirname, 'index.html'), 'utf8')).replace('<!--MM_USER-->', metas);
  res.set('Cache-Control', 'no-store').type('html').send(addons.inject(html, u));
});
// Skins: every css/skin-*.css file is a selectable style. Drop a new file in css/ and it shows up (no code change).
// Optional first-line comment in a skin file:  /* @label My Fancy Name */  (otherwise the label is made from the filename).
app.get('/api/skins', async (req, res) => {
  try {
    const dir = path.join(__dirname, 'css');
    const files = (await fs.readdir(dir)).filter(f => /^skin-[a-z0-9_-]+\.css$/i.test(f)).sort();
    const skins = await Promise.all(files.map(async file => {
      const id = file.slice(5, -4);
      let label = id.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      try {
        const head = (await fs.readFile(path.join(dir, file), 'utf8')).slice(0, 600);
        const m = head.match(/@label\s+([^\r\n*]+?)\s*(?:\*\/|\r|\n|$)/);
        if (m) label = m[1];
      } catch {}
      return { id, label, file: 'css/' + file };
    }));
    res.set('Cache-Control', 'no-store').json({ skins });
  } catch (err) {
    res.json({ skins: [] });
  }
});
// Add-on files are only sent to the users that add-on applies to; everyone else gets a 404.
app.get('/addons/:name/:file', requireAuthPage, (req, res) => {
  const file = addons.file(req.params.name, req.params.file, req.user);
  if (!file) return res.sendStatus(404);
  res.set('Cache-Control', 'no-store').sendFile(file);
});
app.use('/css', requireAuthPage, express.static(path.join(__dirname, 'css'), { dotfiles: 'deny' }));
app.use('/js', requireAuthPage, express.static(path.join(__dirname, 'js'), { dotfiles: 'deny' }));

// Image fetcher: the browser cannot download most web images itself (CORS), so the server does it.
// Only public http(s) addresses are allowed, so this can never be used to reach your own network.
class ImageError extends Error {}
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
  return v === '::' || v === '::1' || /^(fc|fd|fe[89ab])/.test(v);
}
async function assertPublicUrl(raw) {
  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol)) throw new ImageError('Only http(s) links are allowed.');
  const addrs = await dns.lookup(url.hostname, { all: true });
  if (!addrs.length || addrs.some(a => isPrivateIp(a.address))) throw new ImageError('That address is not allowed.');
  return url;
}
app.get('/api/image', async (req, res) => {
  try {
    let url = String(req.query.url || '');
    let r;
    for (let hop = 0; hop < 4; hop++) {
      const u = await assertPublicUrl(url);
      r = await fetch(u, {
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
        headers: { 'User-Agent': 'Mozilla/5.0 (LearningMap)', 'Accept': 'image/*' }
      });
      const loc = r.headers.get('location');
      if (r.status >= 300 && r.status < 400 && loc) { url = new URL(loc, u).href; continue; }
      break;
    }
    if (!r || !r.ok) throw new ImageError('The site did not return the image (status ' + (r ? r.status : '?') + ').');
    const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!type.startsWith('image/')) throw new ImageError('That link is not an image.');
    const chunks = []; let size = 0;
    for await (const c of r.body) {
      size += c.length;
      if (size > 12 * 1024 * 1024) throw new ImageError('That image is too large.');
      chunks.push(c);
    }
    res.set({ 'Content-Type': type, 'Cache-Control': 'private, max-age=300' }).send(Buffer.concat(chunks));
  } catch (err) {
    if (!(err instanceof ImageError)) console.error('[image]', err);
    res.status(502).json({ error: { message: err instanceof ImageError ? err.message : 'Could not fetch the image.' } });
  }
});

// Proxy endpoint for OpenAI-compatible Chat Completions
app.post('/api/chat', async (req, res) => {
  const apiKey = process.env.LLM_API_KEY;
  const baseUrl = (process.env.LLM_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
  const model = process.env.LLM_MODEL;

  if (!apiKey || !model) {
    return sendPublicError(res, 'ai', 503, 'Backend is missing LLM_API_KEY or LLM_MODEL in .env');
  }

  const wantsStream = req.body.stream === true;
  const ac = new AbortController();
  res.on('close', () => { if (!res.writableEnded) ac.abort(); }); // stop upstream if the browser disconnects

  try {
    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      signal: ac.signal,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        messages: addons.chatMessages(req.body.messages, req.user),
        ...(Array.isArray(req.body.tools) && req.body.tools.length
          ? {
              tools: req.body.tools.slice(0, 12),
              tool_choice: ['auto', 'none'].includes(req.body.tool_choice) ? req.body.tool_choice : 'auto'
            }
          : {}),
        ...(wantsStream ? { stream: true, stream_options: { include_usage: true } } : {})
      })
    });

    // Streaming: pipe the provider's SSE straight through to the browser
    if (wantsStream && upstream.ok && upstream.body) {
      res.status(200).set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no' // stops nginx-style proxies from buffering
      });
      res.flushHeaders();
      await pipeSafeSSE(upstream.body, res);
      return res.end();
    }

    // Non-streaming (and errors): same as before
    const data = await upstream.json().catch(() => null); // some failures come back as HTML
    if (!upstream.ok || !data || data.error) {
      const status = upstream.ok ? Number(data?.error?.code) || 502 : upstream.status;
      // The app retries without tools for models that can't use them, so it needs to know that one case.
      const noTools = req.body.tools?.length && [400, 404, 422].includes(status) && /tool|function|schema/i.test(data?.error?.message || '');
      return sendPublicError(res, 'ai', status, data?.error || data, noTools ? 'tools_unsupported' : undefined);
    }
    res.json(data);
  } catch (err) {
    if (ac.signal.aborted) return;                       // client left, nothing to send
    if (res.headersSent) { console.error('[ai] stream failed:', err); return res.end(); }
    sendPublicError(res, 'ai', 502, err);
  }
});

// Text to speech (OpenRouter /audio/speech). Uses the same LLM_API_KEY / LLM_BASE_URL as chat; the model comes from TTS_MODEL in .env.
// Optional: TTS_VOICE (sent as "voice" when set, e.g. nadine), TTS_FORMAT = mp3 (default) | pcm, TTS_PCM_RATE (pcm sample rate in Hz, default 24000).
// pcm is raw audio a browser cannot play by itself, so the server wraps it in a WAV header (16-bit mono). Nothing is ever written to disk: audio only passes through memory. Long text is split into chunks, voiced a few at a time, and the mp3 parts are joined in order.
function wavFromPcm(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
const TTS_CHUNK = 2500, TTS_MAX_CHARS = 24000, TTS_PARALLEL = 3;
function splitForTts(text) {
  const parts = [];
  for (const para of text.split(/\n{2,}/)) {
    let cur = '';
    for (const s of para.match(/[^.!?。！？]+[.!?。！？]*\s*|\S+/g) || []) {
      if (cur && (cur + s).length > TTS_CHUNK) { parts.push(cur.trim()); cur = ''; }
      cur += s;
      while (cur.length > TTS_CHUNK) { parts.push(cur.slice(0, TTS_CHUNK)); cur = cur.slice(TTS_CHUNK); } // a single endless "sentence"
    }
    if (cur.trim()) parts.push(cur.trim());
  }
  // merge neighbours back together while they still fit, so we make as few requests as possible
  const out = [];
  for (const p of parts) {
    if (out.length && (out[out.length - 1] + '\n\n' + p).length <= TTS_CHUNK) out[out.length - 1] += '\n\n' + p;
    else out.push(p);
  }
  return out;
}
app.post('/api/tts', async (req, res) => {
  const apiKey = process.env.LLM_API_KEY;
  const baseUrl = (process.env.LLM_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
  const model = process.env.TTS_MODEL;
  const fmt = String(process.env.TTS_FORMAT || 'mp3').toLowerCase() === 'pcm' ? 'pcm' : 'mp3';
  const rate = Number(process.env.TTS_PCM_RATE) || 24000;
  if (!apiKey || !model) {
    return sendPublicError(res, 'speech', 503, 'Backend is missing LLM_API_KEY or TTS_MODEL in .env');
  }
  let text = String(req.body.text || '').trim();
  if (!text) return res.status(400).json({ error: { message: 'There is no text to read.' } });
  const truncated = text.length > TTS_MAX_CHARS;
  if (truncated) text = text.slice(0, TTS_MAX_CHARS);
  const chunks = splitForTts(text);

  const ac = new AbortController();
  res.on('close', () => { if (!res.writableEnded) ac.abort(); });

  const speak = async input => {
    const r = await fetch(`${baseUrl}/audio/speech`, {
      method: 'POST',
      signal: ac.signal,
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
      body: JSON.stringify({
        model, input, response_format: fmt,
        ...(process.env.TTS_VOICE ? { voice: process.env.TTS_VOICE } : {})
      })
    });
    if (!r.ok) {
      let msg = '';
      try { const j = await r.json(); msg = (j.error && j.error.message) || j.message || ''; } catch {}
      const err = new Error(msg || `The speech provider returned status ${r.status}.`);
      err.status = r.status;
      throw err;
    }
    return Buffer.from(await r.arrayBuffer());
  };

  try {
    const bufs = new Array(chunks.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(TTS_PARALLEL, chunks.length) }, async () => {
      while (next < chunks.length) { const i = next++; bufs[i] = await speak(chunks[i]); }
    }));
    const body = Buffer.concat(bufs);
    res.set({
      'Content-Type': fmt === 'pcm' ? 'audio/wav' : 'audio/mpeg',
      'Cache-Control': 'private, max-age=300',
      ...(truncated ? { 'X-TTS-Truncated': '1' } : {})
    }).send(fmt === 'pcm' ? wavFromPcm(body, rate) : body);
  } catch (err) {
    ac.abort();
    if (res.headersSent || res.writableEnded) return;
    sendPublicError(res, 'speech', err.status, err);
  }
});

// Proxy endpoint for Exa.ai search
app.post('/api/exa', async (req, res) => {
  const exaKey = process.env.EXA_API_KEY;
  if (!exaKey) {
    return res.json({ results: [], disabled: true });
  }

  try {
    const upstream = await fetch('https://api.exa.ai/search', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': exaKey
      },
      body: JSON.stringify({
        query: req.body.query,
        numResults: Math.min(10, Math.max(1, Number(req.body.numResults) || 5)),
        type: 'auto',
        contents: {
          highlights: true,
          extras: { imageLinks: Math.min(6, Math.max(0, Number(req.body.imageLinks ?? 3))) }
        }
      })
    });

    const data = await upstream.json().catch(() => null);
    if (!upstream.ok || !data) {
      return sendPublicError(res, 'search', upstream.ok ? 502 : upstream.status, data);
    }
    res.json(data);
  } catch (err) {
    sendPublicError(res, 'search', 502, err);
  }
});

app.use(authErrorHandler);   // must come after every route

try { await initDb(); await bootstrapAdmin(); }
catch (err) { console.error('\nCannot start: ' + err.message + '\n'); process.exit(1); }
app.listen(PORT, () => {
  console.log(`Mavie Learning Maps running at http://localhost:${PORT}`);
});