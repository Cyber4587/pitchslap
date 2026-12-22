import { extractJSON } from './_core.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const RETRYABLE = new Set([429, 500, 502, 503, 504]);

export function apiKey() {
  return (process.env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, '');
}

export function textModels() {
  const primary = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
  return [...new Set([primary, 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.5-flash'])];
}

export function ttsModels() {
  const primary = (process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts').trim();
  return [...new Set([primary, 'gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts'])];
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function callGemini(model, body, timeoutMs = 25000) {
  const key = apiKey();
  if (!key) throw Object.assign(new Error('GEMINI_API_KEY is not configured'), { status: 503 });
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`${BASE}/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (res.ok) return await res.json();
      const detail = (await res.text()).slice(0, 300);
      lastErr = Object.assign(new Error(`Gemini ${model} HTTP ${res.status}: ${detail}`), { status: res.status });
      if (!RETRYABLE.has(res.status)) break;
    } catch (e) {
      lastErr = e.name === 'AbortError' ? Object.assign(new Error(`Gemini ${model} timed out`), { status: 504 }) : e;
    } finally {
      clearTimeout(t);
    }
    if (attempt === 0) await sleep(700);
  }
  throw lastErr;
}

/** Structured JSON generation with model fallback chain. */
export async function generateJSON({ system, prompt, schema, temperature = 0.9, timeoutMs, parts = [] }) {
  let lastErr;
  for (const model of textModels()) {
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [...parts, { text: prompt }] }],
      generationConfig: { temperature, responseMimeType: 'application/json', responseSchema: schema },
    };
    if (/2\.5-flash/.test(model)) body.generationConfig.thinkingConfig = { thinkingBudget: 0 };
    else if (/^gemini-[3-9]/.test(model)) body.generationConfig.thinkingConfig = { thinkingLevel: process.env.GEMINI_THINKING || 'minimal' };
    try {
      let data;
      try {
        data = await callGemini(model, body, timeoutMs);
      } catch (e) {
        if (e.status !== 400 || !body.generationConfig.thinkingConfig) throw e;
        delete body.generationConfig.thinkingConfig; // model rejected thinking config: retry plain
        data = await callGemini(model, body, timeoutMs);
      }
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      return { json: extractJSON(text), model };
    } catch (e) {
      lastErr = e;
      if (e.status === 503 && /not configured/.test(e.message)) break;
      // 400/404 => try next model; 401/403 => key problem, stop
      if (e.status === 401 || e.status === 403) break;
    }
  }
  throw lastErr;
}

export function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch { return {}; }
}
