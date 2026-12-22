import { JUDGES, REBUT_SCHEMA, cleanText, clamp, normalizeIntensity, rebutPrompt } from './_core.js';
import { generateJSON, readBody } from './_gemini.js';
import { guardApi } from './_guard.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!guardApi(req, res, { bucket: 'rebut', max: 24, windowMs: 60000, maxBytes: 32 * 1024 })) return;
  const b = readBody(req);
  const judge = JUDGES.find((j) => j.id === b.judgeId);
  const rawAnswer = String(b.answer ?? '').trim();
  if (rawAnswer.length > 600) return res.status(400).json({ error: 'Answer must be 600 characters or fewer.' });
  const answer = cleanText(rawAnswer, 600);
  if (!judge || answer.length < 3) return res.status(400).json({ error: 'Pick a judge and type a real answer.' });
  const score = clamp(b.score, 1, 10);
  try {
    const { json, model } = await generateJSON({
      ...rebutPrompt(judge, { pitch: cleanText(b.pitch, 2000), question: cleanText(b.question, 220), answer, score, intensity: normalizeIntensity(b.intensity) }),
      schema: REBUT_SCHEMA,
      temperature: 0.9,
    });
    const newScore = clamp(json.newScore, Math.max(1, score - 1), Math.min(10, score + 2));
    return res.status(200).json({ reply: cleanText(json.reply, 300), newScore, previous: score, model });
  } catch (e) {
    console.error('[rebut]', e.message);
    return res.status(502).json({ error: 'Judge is thinking too hard. Try again.', detail: e.message.slice(0, 200) });
  }
}
