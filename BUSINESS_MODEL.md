# PitchSlap — Business Model & Monetization Strategy

## 1. Value Proposition
PitchSlap is a live, voiced, multi-agent AI pitch rehearsal room for founders, student entrepreneurs, and accelerator cohorts. Instead of getting polite feedback from friends or generic praise from a single chatbot, builders upload a PDF pitch deck (or snap a photo of a slide) and get grilled in ~10 seconds by three independent AI judges (Shark VC, Principal Engineer, Real User) plus a Chair agent that computes deterministic scores, rewrites the pitch, and tracks improvement across versions.

---

## 2. Revenue Model (Freemium + B2B Cohort SaaS)

| Tier | Target Customer | Price | Included Features |
| :--- | :--- | :--- | :--- |
| **Free** | Early founders & hackathon builders | **$0** | 3 text roasts/day, browser voice, shareable roast copy |
| **Founder Pro** | Active founders raising pre-seed/seed or entering competitions | **$12 / month** | Unlimited roasts & Clap-Backs, PDF & slide-photo Deck Reader, neural judge voices, score history, printable scorecards |
| **Cohort** | Universities, EdTech bootcamps, accelerators & hackathon organizers | **$249 / month** | Up to 50 founders/students, organizer readiness dashboard, custom judge personas & rubrics, demo-day readiness ranking |

*(Note: Waitlist signups are captured live via `POST /api/waitlist` in the app; founding members receive 50% off Founder Pro at launch.)*

---

## 3. Unit Economics (Assumptions to Validate)
- **Variable AI Cost (COGS):** Running Gemini Flash-Lite for Deck Reader + 3 parallel judges + Chair + neural TTS costs an estimated **$0.01–$0.03 per full roast**.
- **Founder Pro Margin:** Assuming an active Pro user runs 40 roasts/month (~$0.80–$1.20 in AI inference), target gross margin on the $12/month plan is **~85–90%**.
- **Infrastructure Overhead:** Zero npm dependencies, static frontend + serverless API routes keep baseline hosting costs near zero until scale.
- **Initial Revenue Milestone (Target):** 500 Founder Pro subscribers ($6,000 MRR) + 25 Cohort accounts ($6,225 MRR) = **~$12,225 MRR (~$146k ARR)**.

---

## 4. Go-To-Market (GTM) Loop
1. **Product-Led Virality:** Founders share brutal, funny roast quotes and LARP Meter scores on X, LinkedIn, and Discord — every shared roast links back to PitchSlap.
2. **Campus & Hackathon Wedges:** Partner with university entrepreneurship labs, EdTech bootcamps, and online hackathons by offering free pilot Cohort seats in exchange for demo-day feedback.
3. **B2B Conversion:** Convert organizers onto the $249/month Cohort plan with custom rubrics and cohort-wide readiness tracking.

---

## 5. Third-Party Tools, APIs & Acknowledgements
All third-party services and resources used in PitchSlap:
- **Google Gemini API (`generativelanguage.googleapis.com`):** Multimodal PDF/image reading, structured JSON agent outputs (`gemini-3.5-flash-lite` with fallback chain), and neural text-to-speech (`gemini-3.8-flash-tts` / `gemini-2.5-flash-preview-tts`).
- **Google Fonts:** `Inter` and `Space Grotesk` web fonts.
- **Browser Web APIs:** Web Audio API, `speechSynthesis` fallback, Canvas API (client-side image downscaling), `localStorage` (score history), and Print CSS (scorecard & pitch deck PDF export).
- **Runtime & Hosting:** Node.js built-in modules (`node:http`, `node:fs`, `node:test`) and Vercel serverless deployment. Zero external npm packages.
