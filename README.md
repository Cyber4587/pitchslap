# PitchSlap — Live AI Judging Room (3 Judges + 1 Chair)

> Stress-test your startup pitch or investor deck in a live multi-agent AI judging room **before** demo day.
> Built for **Agora Edtech Sprint (HCM) / VisionTech Hackathon** (Dec 2026).

- **Repository:** [github.com/Cyber4587/pitchslap](https://github.com/Cyber4587/pitchslap)
- **10-Slide Investor Deck:** `/deck.html` (printable to landscape PDF)
- **Business Model:** [BUSINESS_MODEL.md](BUSINESS_MODEL.md)
- **Auto-Pilot Guided Demo:** `/?tour=1`

---

## The Problem

Early-stage founders, student builders, and hackathon teams rehearse in an echo chamber. Friends are too polite, generic chatbots flatter weak ideas, and human mentors cannot run live 3-on-1 mock panels for every team before demo day. Teams rarely fail on their opening script — they stall when a judge asks one sharp follow-up question about moat, pricing, or technical feasibility.

---

## Features

- **Live Judging Room Reveal:** Submit a pitch and watch 3 independent AI judges enter one by one, scores count up, and The Gavel's **FUND / PIVOT / LARP** stamp slam down.
- **Multimodal Deck Reader:** Attach or drag-and-drop a **PDF pitch deck** (up to 3 MB) or **snap a photo of a slide** on mobile. PitchSlap extracts what the deck claims and flags missing investor sections (Traction, Business Model, Competition, Ask, etc.).
- **Live Mic Pitching:** Tap **Speak pitch** to pitch out loud via the browser Web Speech API (Chrome/Edge).
- **EdTech Sprint & General VC Tracks:** Configure **Track**, **Market** (including Vietnam (HCM), Global, Nigeria, India, US, UK, EU, or Custom), and **Heat** inside the compact **Settings** drawer.
- **3 Judges + 1 Chair Neural Voices:** Hear each judge's roast in their own Gemini TTS voice (Charon, Kore, Puck) plus The Gavel chair (Despina), with automatic browser `speechSynthesis` fallback.
- **Live Clap-Back Rebuttals:** Answer any judge's tough follow-up question and watch their score (`-1` to `+2`) and vote update in real time.
- **Auto-Fix & Honest Score Delta:** Apply The Gavel's rewritten pitch, re-judge it, and see the **real measured score change** (e.g. `5.7 → 7.7`) — never faked — alongside a persistent `localStorage` score-climb chart.
- **See an Example & Auto-Pilot:** No fake verdict shown on first load. Click **See an example** for a clearly labelled cached ruling (with distinct scores per judge), or **Auto-Pilot** for a hands-free guided walkthrough.
- **Commercial Ready:** Freemium + B2B Cohort pricing (`POST /api/waitlist`) and a 10-slide printable investor deck at `/deck.html`.

---

## Use of Google Gemini

PitchSlap is a **5-stage multi-agent pipeline**, not a single-prompt wrapper:

| Stage | Component | Gemini Model / Mechanism |
| :--- | :--- | :--- |
| **0. Deck Reader** | Reads PDF decks or slide photos into a faithful summary + missing-section audit | `gemini-3.5-flash-lite` (multimodal `inlineData` + `responseSchema` JSON) |
| **1. 3 Parallel Judges** | Vex Moneta (Shark VC), Ada Kernel (Principal Engineer), Mo Everyday (Real User) | 3 concurrent `generateContent` calls via `Promise.allSettled`, strict JSON schema |
| **2. Deterministic Math** | Computes panel average, votes, LARP Meter (0–100%), and `FUND / PIVOT / LARP` | Pure deterministic server-side JavaScript (`api/_core.js`) |
| **3. 1 Chair Agent** | The Gavel synthesizes all 3 judges into top fixes and a rewritten pitch | `gemini-3.5-flash-lite` structured JSON output |
| **4. Rebuttal & Voices** | Live Clap-Back re-scoring (bounded `-1..+2`) + 3 judge & 1 chair neural voices | `gemini-3.5-flash-lite` + `gemini-3.8-flash-tts` (24 kHz PCM → WAV) |

- **Verified Live AI Health Check:** `GET /api/health` runs a cached lightweight probe against the Gemini API so the **Live AI** badge only lights up green when Gemini actually responds.
- **Security & Abuse Protection:** Per-IP sliding-window rate limits (`429`), per-route payload size caps (`413`), security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`), prompt-injection isolation, server-side clamping, and client-side HTML escaping. Zero API keys in frontend code or git history.

---

## Setup & Run Locally

**Requirements:** Node.js `>= 20` (zero external npm packages required).

```bash
# 1. Clone the repo
git clone https://github.com/Cyber4587/pitchslap.git
cd pitchslap

# 2. Add your Google AI Studio Gemini API key (never commit .env.local)
echo GEMINI_API_KEY=your_key_here > .env.local

# 3. Start the local server (optional: set PORT=3010)
npm run dev
# App: http://localhost:3000
# Investor Deck: http://localhost:3000/deck.html

# 4. Run automated unit tests
npm test
```

### Deploy on Vercel

1. Import `Cyber4587/pitchslap` in [vercel.com/new](https://vercel.com/new).
2. Add `GEMINI_API_KEY` under **Environment Variables** (optional: `GEMINI_MODEL`, `GEMINI_TTS_MODEL`, `WAITLIST_WEBHOOK_URL`).
3. Deploy — `vercel.json` serves `public/` statically and routes `/api/*` as Node serverless functions.

---

## Third-Party Acknowledgements

- **Google Gemini API** (`gemini-3.5-flash-lite` with fallback chain, `gemini-3.8-flash-tts` / `gemini-2.5-flash-preview-tts`)
- **Google Fonts** (`Inter`, `Space Grotesk`)
- **Browser Web APIs** (`Web Audio`, `SpeechRecognition`, `speechSynthesis`, `Canvas`, `localStorage`, Print CSS)
- **Node.js** built-ins & **Vercel** serverless runtime (zero external npm dependencies)
