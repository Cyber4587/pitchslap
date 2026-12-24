import { cleanText, isValidEmail } from './_core.js';
import { readBody } from './_gemini.js';
import { guardApi } from './_guard.js';

const PLANS = ['free', 'founder', 'cohort'];

// Waitlist capture. Entries are written to the server log (visible in Vercel > Logs).
// If WAITLIST_WEBHOOK_URL is set (e.g. a Google Sheets / Zapier / Discord webhook), entries are forwarded there too.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!guardApi(req, res, { bucket: 'waitlist', max: 12, windowMs: 60000, maxBytes: 8 * 1024 })) return;
  const b = readBody(req);
  const email = cleanText(b.email, 254).toLowerCase();
  if (!isValidEmail(email)) return res.status(400).json({ error: 'Enter a valid email.' });
  const plan = PLANS.includes(b.plan) ? b.plan : 'founder';
  const entry = { email, plan, org: cleanText(b.org, 80), at: new Date().toISOString() };
  console.log('[waitlist]', JSON.stringify(entry));
  const hook = (process.env.WAITLIST_WEBHOOK_URL || '').trim();
  if (hook && /^https:\/\//i.test(hook)) {
    try {
      await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: `PitchSlap waitlist: ${email} (${plan})`, ...entry }), signal: AbortSignal.timeout(5000) });
    } catch (e) { console.error('[waitlist] webhook failed', e.message); }
  }
  return res.status(200).json({ ok: true, plan });
}
