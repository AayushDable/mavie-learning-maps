// Push alerts through ntfy. NTFY_URL is the full topic address, e.g. https://ntfy.sh/your-long-random-topic
export async function notifyAdmin(message) {
  const url = process.env.NTFY_URL;
  if (!url) return console.warn('NTFY_URL is not set, no alert sent:', message);
  try {
    const r = await fetch(url, { method: 'POST', headers: { Title: 'Mavie Learning Maps' }, body: message, signal: AbortSignal.timeout(8000) });
    if (!r.ok) console.error('Alert failed: HTTP', r.status);
  } catch (e) { console.error('Alert failed:', e.message); }
}
