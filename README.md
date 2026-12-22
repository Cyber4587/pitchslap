# PitchSlap — Three AI judges. Zero mercy.

> Get your startup pitch roasted by a live multi-agent AI panel **before** the real judges do.
> Built solo in 6 hours at **LARPATHON** (Dec 22, 2026).

**Live:** https://pitchsl.app · **Demo video:** _add link_ · **Auto-Pilot tour:** https://pitchsl.app/?tour=1

## What it does

Paste a pitch (or tap a preset). Three independent AI judge agents score it in parallel, roast it **out loud in their own neural voices**, and vote. A fourth chair agent, **The Gavel**, issues the ruling (**FUND / PIVOT / LARP**), a **LARP Meter**, the top 3 fixes and a rewritten pitch. Then:

- **Clap Back:** answer any judge's tough question; that judge re-scores you live and the verdict can flip.
- **Auto-Fix & Re-Roast:** one click swaps in the Gavel's rewrite and re-runs the panel, so you can watch your score climb.
- **Hear the Panel:** each judge speaks with a distinct Gemini TTS voice (Charon, Kore, Puck), and the Gavel speaks with Despina.
- **Worldwide:** judges adapt to your market (Nigeria, India, UK, EU, UAE... or type your own city).
- **Demo-proof:** cached rulings and an offline heuristic panel mean it never dead-ends, even if the API fails.

| Judge | Lens |
|---|---|
| Vex Moneta, The Shark VC | Market, business model, moat, can it return a fund |
| Ada Kernel, Principal Engineer | Feasibility, "is the AI real or a wrapper", the LARP detector |
| Mo Everyday, The Real User | Would a normal human get it in 5 seconds, pay, and keep using it |
| The Gavel, Chair | Synthesizes, decides, rewrites |

## Architecture

```
Browser (vanilla JS, PWA, Web Audio)
   │ POST /api/roast
   ▼
Stage 1  ─ 3 judge agents in parallel (Gemini 2.5 Flash, persona + lens, responseSchema JSON)
Stage 2  ─ deterministic panel math → average, votes, LARP meter, FUND/PIVOT/LARP
Stage 3  ─ chair agent synthesizes notes → headline, fixes, rewritten pitch
   │ POST /api/rebut  → single judge re-scores a founder's answer (bounded -1..+2)
   │ POST /api/speak  → Gemini 2.5 Flash TTS → PCM → WAV, one voice per judge
```

- Zero npm dependencies. Static `public/` and Vercel serverless functions in `api/`.
- Model fallback chain (`gemini-2.5-flash` → `gemini-flash-latest` → `gemini-2.5-flash-lite`), 1 retry on 429/5xx, timeouts.
- Prompt-injection hardening: the pitch is treated strictly as data, and output is enforced with a JSON schema and server-side clamps.
- Scores are clamped and normalized server-side, and all output is HTML-escaped client-side.

## Run locally

```bash
echo GEMINI_API_KEY=your_key > .env.local
npm run dev      # http://localhost:3000
npm test         # node --test
```

## Deploy

Import the repo in Vercel, set `GEMINI_API_KEY`, and deploy. Optional: `GEMINI_MODEL`, `GEMINI_TTS_MODEL`.

## AI used

- **Google Gemini 2.5 Flash:** 4 agent calls per roast (3 judges + chair), structured output.
- **Google Gemini 2.5 Flash Preview TTS:** 4 prebuilt voices (Charon, Kore, Puck, Despina).
- Browser `speechSynthesis` as an automatic voice fallback.
