# PitchSlap — Three AI judges. Zero mercy.

> Get your startup pitch and investor deck roasted by a live multi-agent AI panel **before** the real judges do.
> Built for **Agora Edtech Sprint (HCM) / VisionTech Hackathon** (Dec 2026).

**Investor Deck:** `/deck.html` (10-slide web deck, printable to PDF) · **Business Model:** [BUSINESS_MODEL.md](BUSINESS_MODEL.md) · **Auto-Pilot Tour:** `/?tour=1`

## What it does

Upload a **PDF pitch deck**, **snap a photo of a slide**, or paste your pitch. A multimodal **Deck Reader** extracts your claims and flags missing investor sections. Then three independent AI judge agents score it in parallel, roast it **out loud in their own neural voices**, and vote. A chair agent, **The Gavel**, issues the ruling (**FUND / PIVOT / LARP**), a **LARP Meter**, the top 3 fixes, and a rewritten pitch.

- **Multimodal Deck Reader:** Upload PDF decks (up to 3 MB) or phone slide photos; PitchSlap summarizes what the judges saw and lists missing sections (Traction, Business Model, Competition, Ask, etc.).
- **Clap Back:** Answer any judge's tough question; that judge re-scores you live (`-1` to `+2`) and the verdict can flip in real time.
- **Score History & Auto-Fix:** One click swaps in The Gavel's rewrite, re-runs the panel, and plots your score climb across versions in `localStorage`.
- **Hear the Panel:** Distinct Gemini TTS voices per judge (Charon, Kore, Puck) plus Despina for The Gavel, with automatic browser TTS fallback.
- **Commercial Ready:** Built-in Freemium + B2B Cohort pricing, live waitlist capture (`POST /api/waitlist`), and a 10-slide investor deck at `/deck.html`.
- **Demo-Proof:** Cached rulings and an offline heuristic panel ensure zero dead ends if an API fails.

| Agent | Role & Lens |
| :--- | :--- |
| Deck Reader | Multimodal PDF/slide extraction + missing investor-section audit |
| Vex Moneta (Shark VC) | Market size, business model, pricing, moat, return potential |
| Ada Kernel (Principal Engineer) | Technical feasibility, AI wrapper / LARP detection, scalability |
| Mo Everyday (Real User) | 5-second clarity, real customer pain, willingness to pay |
| The Gavel (Chair) | Synthesizes all three judges, delivers fixes & rewritten pitch |

## Architecture

```text
Browser (vanilla JS PWA, Web Audio, Canvas image downscaler, localStorage history)
   │ POST /api/roast
   ▼
Stage 0  ─ Deck Reader agent (multimodal Gemini PDF/image → faithful summary + missing sections)
Stage 1  ─ 3 judge agents in parallel (Gemini 3.5 Flash-Lite, persona + lens, responseSchema JSON)
Stage 2  ─ Deterministic panel math → average, votes, LARP meter, FUND / PIVOT / LARP
Stage 3  ─ Chair agent synthesizes notes → headline, top fixes, rewritten pitch
   │ POST /api/rebut    → single judge re-scores a founder's answer (bounded -1..+2)
   │ POST /api/speak    → Gemini TTS → 24 kHz PCM → WAV, one voice per judge
   │ POST /api/waitlist → captures early-access & Cohort pilot leads
```

- **Zero npm dependencies.** Static frontend in `public/` and Vercel serverless functions in `api/`.
- **Reliability & Security:** Model fallback chain, retries on 429/5xx, timeouts, prompt-injection isolation, base64/size validation, server-side clamping, and client-side HTML escaping.

## Run locally

```bash
echo GEMINI_API_KEY=your_key > .env.local
npm run dev      # http://localhost:3000  (deck at http://localhost:3000/deck.html)
npm test         # node --test
```

## Deploy

Import the repository in Vercel, set `GEMINI_API_KEY` (and optionally `WAITLIST_WEBHOOK_URL`), and deploy.

## Third-Party Acknowledgements

- **Google Gemini API** (`gemini-3.5-flash-lite` with fallback chain, `gemini-3.8-flash-tts` / `gemini-2.5-flash-preview-tts`)
- **Google Fonts** (`Inter`, `Space Grotesk`)
- **Browser Web APIs** (Web Audio, `speechSynthesis`, Canvas, `localStorage`, Print CSS)
- **Node.js** built-ins & **Vercel** serverless runtime (zero external npm packages)
