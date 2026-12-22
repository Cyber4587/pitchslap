import {
  JUDGES, JUDGE_SCHEMA, CHAIR_SCHEMA, cleanText, normalizeRegion, normalizeIntensity, normalizeTrack,
  judgePrompt, chairPrompt, normalizeJudge, computePanel, normalizeChair,
  normalizeDeck, DECK_SCHEMA, DECK_SYSTEM, normalizeDeckSummary,
} from './_core.js';
import { generateJSON, readBody } from './_gemini.js';
import { guardApi } from './_guard.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!guardApi(req, res, { bucket: 'roast', max: 12, windowMs: 60000, maxBytes: 4.5 * 1024 * 1024 })) return;
  const t0 = Date.now();
  const body = readBody(req);
  const rawPitch = String(body.pitch ?? '').trim();
  if (rawPitch.length > 2000) return res.status(400).json({ error: `Pitch is ${rawPitch.length} characters. Keep it under 2,000 characters.` });
  let pitch = cleanText(rawPitch, 2000);
  let deck;
  try { deck = normalizeDeck(body.deck); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!deck && pitch.length < 12) return res.status(400).json({ error: 'Give the panel at least one real sentence, or attach your deck.' });
  const region = normalizeRegion(body.region, body.customRegion);
  const intensity = normalizeIntensity(body.intensity);
  const track = normalizeTrack(body.track);

  try {
    const models = new Set();
    // Agent stage 0 (optional): multimodal Deck Reader turns PDF/slide photos into a faithful pitch summary.
    let deckSummary = null;
    if (deck) {
      const d = await generateJSON({
        system: DECK_SYSTEM,
        prompt: `Read this pitch deck.${pitch ? ` Founder's extra notes: """${pitch}"""` : ''} Return JSON.`,
        parts: [{ inlineData: { mimeType: deck.mimeType, data: deck.data } }],
        schema: DECK_SCHEMA,
        temperature: 0.2,
        timeoutMs: 45000,
      });
      models.add(d.model);
      deckSummary = normalizeDeckSummary(d.json);
      pitch = cleanText(`${deckSummary.company}: ${deckSummary.extractedPitch}${pitch ? `\nFounder notes: ${pitch}` : ''}${deckSummary.missing.length ? `\nDeck is missing: ${deckSummary.missing.join(', ')}.` : ''}`, 2400);
    }

    // Agent stage 1: three independent judge agents run in parallel, each with its own lens.
    const settled = await Promise.allSettled(
      JUDGES.map((j) => generateJSON({ ...judgePrompt(j, { pitch, region, intensity, track }), schema: JUDGE_SCHEMA, temperature: 1 })),
    );
    const ok = settled.filter((s) => s.status === 'fulfilled');
    if (ok.length === 0) throw settled[0].reason;
    const judges = settled.map((s, i) => {
      if (s.status === 'fulfilled') { models.add(s.value.model); return normalizeJudge(s.value.json, JUDGES[i]); }
      return { ...normalizeJudge({ score: 5, roast: 'My mic cut out, so I am abstaining with a solid shrug.', vote: 'OUT' }, JUDGES[i]), abstained: true };
    });

    // Stage 2: deterministic, explainable panel math.
    const panel = computePanel(judges);

    // Stage 3: chair agent synthesizes a ruling + rewrite.
    let chair;
    try {
      const c = await generateJSON({ ...chairPrompt({ pitch, region, judges, panel }), schema: CHAIR_SCHEMA, temperature: 0.7 });
      models.add(c.model);
      chair = normalizeChair(c.json, panel);
    } catch {
      chair = normalizeChair({ headline: `Panel ruling: ${panel.decision}`, summary: 'The chair stepped out, but the judges scores speak for themselves.', topFixes: judges.map((j) => j.fix) }, panel);
    }

    return res.status(200).json({ judges, chair, deck: deckSummary, pitch: deckSummary ? pitch : undefined, meta: { mode: deckSummary ? 'live + deck reader' : 'live', models: [...models], ms: Date.now() - t0, region, intensity, track } });
  } catch (e) {
    console.error('[roast]', e.message);
    return res.status(e.status && e.status < 600 ? (e.status === 400 ? 502 : e.status) : 502).json({ error: 'The AI panel is unavailable right now.', detail: e.message.slice(0, 200) });
  }
}
