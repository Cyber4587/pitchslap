import { apiKey, textModels, ttsModels } from './_gemini.js';
import { guardApi } from './_guard.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
let cache = { at: 0, ai: false, reason: 'unchecked', model: null };
const CACHE_TTL_MS = 60_000;

async function verifyLiveGemini() {
  const key = apiKey();
  if (!key) return { ai: false, reason: 'API key not configured', model: null };
  const now = Date.now();
  if (now - cache.at < CACHE_TTL_MS && cache.at > 0) return cache;

  for (const model of textModels()) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    try {
      const r = await fetch(`${BASE}/${encodeURIComponent(model)}`, {
        method: 'GET',
        headers: { 'x-goog-api-key': key },
        signal: ctrl.signal,
      });
      clearTimeout(t);
      if (r.ok) {
        cache = { at: now, ai: true, reason: 'ok', model };
        return cache;
      }
      if (r.status === 401 || r.status === 403) {
        cache = { at: now, ai: false, reason: `API key rejected (HTTP ${r.status})`, model: null };
        return cache;
      }
    } catch (e) {
      clearTimeout(t);
      cache = { at: now, ai: false, reason: e.name === 'AbortError' ? 'Gemini health check timed out' : 'Gemini unreachable', model: null };
      return cache;
    }
  }
  cache = { at: now, ai: false, reason: 'No configured Gemini text model responded', model: null };
  return cache;
}

export default async function handler(req, res) {
  if (!guardApi(req, res, { bucket: 'health', max: 30, windowMs: 60000, maxBytes: 4096 })) return;
  const status = await verifyLiveGemini();
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    ok: true,
    ai: status.ai,
    reason: status.reason,
    activeModel: status.model,
    models: textModels(),
    tts: ttsModels(),
  });
}
