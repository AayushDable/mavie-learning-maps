// Provider errors (OpenRouter, Exa...) can hold key ids, spend limits, model names and account links.
// The browser only ever gets the plain messages below; the full detail goes to the server log.

const NAMES = { ai: 'The AI tutor', speech: 'Voice playback', search: 'Web search' };

export function publicError(kind, status) {
  const name = NAMES[kind];
  if (status === 429) return { status: 429, message: `${name} is busy right now. Please wait a moment and try again.` };
  if ([400, 413, 422].includes(status)) return { status: 400, message: `${name} couldn't process that request. Try something shorter, or remove any attached image.` };
  // Never pass 401/403 through: the browser would read them as "your login expired".
  if ([401, 402, 403, 404].includes(status)) return { status: 503, message: `${name} is unavailable right now. Please try again later.` };
  return { status: 502, message: `${name} is having trouble right now. Please try again in a moment.` };
}

export function sendPublicError(res, kind, status, detail, code) {
  console.error(`[${kind}] ${status || 'no status'}:`, detail);
  const e = publicError(kind, status);
  res.status(e.status).json({ error: { message: e.message, ...(code ? { code } : {}) } });
}

// Pipes a provider's SSE stream to the browser, replacing any error event inside it.
export async function pipeSafeSSE(body, res) {
  const decoder = new TextDecoder();
  let buf = '';
  const clean = line => {
    if (!line.startsWith('data:') || !line.includes('"error"')) return line;
    let data;
    try { data = JSON.parse(line.slice(5)); } catch { return line; }
    if (!data.error) return line;                       // normal text that just mentions "error"
    console.error('[ai] error inside stream:', data.error);
    return 'data: ' + JSON.stringify({ error: { message: publicError('ai', Number(data.error.code)).message } });
  };
  for await (const chunk of body) {
    buf += decoder.decode(chunk, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop();                                  // keep the unfinished line for the next chunk
    if (lines.length) res.write(lines.map(clean).join('\n') + '\n');
  }
  buf += decoder.decode();
  if (buf) res.write(clean(buf));
}
