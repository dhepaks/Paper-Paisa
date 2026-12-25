# Paper Paisa — Sarvam Year-End Hackathon MVP

**Restoring the physical pain of paying in the UPI era.**

### Live Demo

- **Live App (Tactile Cash Counting home):** [paper-paisa.onrender.com](https://paper-paisa.onrender.com)
- **Direct ₹1,200 stack:** [paper-paisa.onrender.com/?amount=1200](https://paper-paisa.onrender.com/?amount=1200)

> *Best experienced on mobile (or a narrow viewport) with sound on. Note: Render's free tier may take ~30s to wake on the first visit.*

Digital UPI payments make ₹5,000 feel identical to ₹50. **Paper Paisa** turns every expense back into a physical stack of ₹500, ₹100, and ₹10 notes you have to flick through—paired with a warm, instant reaction in your family's voice via **Sarvam AI**.

## Lean & Intelligent Architecture

- **Zero-LLM local cash math:** Denomination breakdowns (`All ₹500`, `All ₹100`, `All ₹10`, `Mix`), swipe stack counting, and SMS regex/filtering run 100% in client-side JavaScript—instant, deterministic, zero token waste.
- **Privacy-first on-device SMS filtering:** Personal chats and OTPs stay local; only expense metadata (`merchant`, `category`, `amount`) is sent to trigger a spoken nudge.
- **Real-time contextual Sarvam AI nudges:**
  - `POST /api/nudge` → **Sarvam Chat API (`sarvam-105b-conversations`)** generates one crisp, witty, relatable 1-sentence reaction (max 15 words) for the exact merchant, amount, persona, and language—appreciating small frugal spends and giving a gentle reality check on big ones.
  - `POST /api/tts` → **Sarvam Bulbul TTS (`bulbul:v4-flash`)** speaks the reaction aloud in `en-IN`, `hi-IN`, `te-IN`, `ta-IN`, or `kn-IN` with language-matched speakers.
  - `POST /api/voice-clone` → **Sarvam Instant Voice Cloning API (`/voices/create` & `/voices/clone`)** accepts a 10-second `MediaRecorder` family voice sample, with graceful fallback to a matched Bulbul preset speaker.

## Screens & Flow

1. **Tactile Cash Counting — Home (`public/index.html`)** — Opens directly onto the interactive stack using local `note-500.png`, `note-100.png`, and `note-10.png` images with real Indian note proportions, crisp left-swipe physics, green `COUNTED ✓` stamp, Web Audio paper-flick sound, Portrait/Landscape toggle, and live Sarvam voice nudges at start, halfway, and completion.
2. **Spends & SMS (`public/expenses.html`)** — Daily/monthly totals, on-device SMS simulator, manual entry, and clickable expense rows that immediately trigger a live Sarvam nudge toast + spoken audio and launch straight into counting.
3. **Family Voice (`public/voice.html`)** — Language & persona selectors (including **Multiple** round-robin mode: Mom → Dad → Grandma → Grandpa and custom family member creation), language-matched calibration prompts, live `POST /api/nudge` preview with **Play Nudge**, and 10s `MediaRecorder` voice cloning.

All state persists locally via `localStorage` (`todayTotal`, `monthTotal`, `expenses`, `activeExpense`, `selectedLanguage`, `selectedPersona`, `clonedVoiceIds`).

## Setup & Run

```bash
npm install
npm start
```

Ensure `.env` contains `SARVAM_API_KEY=...` (gitignored). Open `http://localhost:3000`.
