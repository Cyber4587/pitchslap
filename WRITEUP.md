# Devpost Technical Write-up (paste-ready)

## PitchSlap — Three AI judges. Zero mercy.

**What I built:** PitchSlap is a live, voiced, multi-agent AI judging panel for startup pitches. You paste a pitch. Three independent AI judges (a Shark VC, a Principal Engineer and a Real User) each score it through their own lens, roast it in one line, list red flags, vote IN or OUT, and ask one tough question. A chair agent, The Gavel, then issues a FUND / PIVOT / LARP ruling with a LARP Meter, the top 3 fixes and a rewritten pitch. You can **clap back** to any judge and watch your score and verdict change live, or hit **Auto-Fix & Re-Roast** to see the rewritten pitch climb the scoreboard. Every judge speaks in a distinct neural voice.

**Why:** Every hackathon and accelerator ends with founders getting grilled. PitchSlap is the rehearsal room: honest and funny feedback in about 10 seconds, so you show up with the LARP removed.

**AI models / agents / APIs:**
- **Google Gemini 2.5 Flash:** 4 agent calls per roast. 3 judge agents run in parallel with separate personas, evaluation lenses and `responseSchema`-enforced JSON. A chair agent then synthesizes their notes. A 5th rebuttal agent re-scores founder answers within bounds (-1 to +2).
- **Deterministic panel math** between the agent stages decides the verdict, so the LARP Meter is explainable and not just the model's mood.
- **Google Gemini 2.5 Flash Preview TTS:** 4 prebuilt voices (Charon, Kore, Puck, Despina) with per-character style prompting. Raw 24 kHz PCM is wrapped into WAV on the server and played through Web Audio.
- **Reliability:** model fallback chain, retry on 429/5xx, timeouts, prompt-injection hardening, server-side clamping, cached demo rulings and an offline heuristic panel so the demo never dead-ends.

**Stack:** Vanilla JS PWA (mobile-first, zero dependencies) and Vercel serverless functions (Node). `node --test` unit tests cover parsing, scoring and the WAV encoder.

**Domain:** `pitchsl.app`, read as "pitch slap". It's an app that slaps your pitch into shape.
