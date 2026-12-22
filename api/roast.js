import {
  JUDGES, JUDGE_SCHEMA, CHAIR_SCHEMA, cleanText, normalizeRegion, normalizeIntensity,
  judgePrompt, chairPrompt, normalizeJudge, computePanel, normalizeChair,
} from './_core.js';
import { generateJSON, readBody } from './_gemini.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const t0 = Date.now();
  const body = readBody(req);
  const pitch = cleanText(body.pitch, 2000);
  if (pitch.length < 12) return res.status(400).json({ error: 'Give the panel at least one real sentence to roast.' });
  const region = normalizeRegion(body.region, body.customRegion);
  const intensity = normalizeIntensity(body.intensity);

  try {
    // Agent stage 1: three independent judge agents run in parallel, each with its own lens.
    const settled = await Promise.allSettled(
      JUDGES.map((j) => generateJSON({ ...judgePrompt(j, { pitch, region, intensity }), schema: JUDGE_SCHEMA, temperature: 1 })),
    );
    const ok = settled.filter((s) => s.status === 'fulfilled');
    if (ok.length === 0) throw settled[0].reason;
    const models = new Set();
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

    return res.status(200).json({ judges, chair, meta: { mode: 'live', models: [...models], ms: Date.now() - t0, region, intensity } });
  } catch (e) {
    console.error('[roast]', e.message);
    return res.status(e.status && e.status < 600 ? (e.status === 400 ? 502 : e.status) : 502).json({ error: 'The AI panel is unavailable right now.', detail: e.message.slice(0, 200) });
  }
}
