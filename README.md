# Paper Paisa — Day-1 Progress Summary

Minimal Day-1 scaffold connecting a two-screen web UI to **Sarvam AI** via a thin, zero-dependency Node.js backend proxy (keeping `SARVAM_API_KEY` strictly server-side).

## Project Structure

```
paper-paisa/
├── .env                  # SARVAM_API_KEY=... (gitignored)
├── .gitignore            # ignores .env and node_modules/
├── package.json
├── server.js             # thin backend proxy for Sarvam Token Factory & Bulbul
├── README.md             # Day-1 progress summary
└── public/
    ├── index.html        # Screen 1 (Home) + Screen 2 (Swipe Stack)
    ├── note-100.png      # ₹100 placeholder image
    └── note-10.png       # ₹10 placeholder image
```

## What's Working (Day 1)

- **Backend proxy (`server.js`)**
  - `POST /api/chat` → proxies to Sarvam Token Factory (`https://api.sarvam.ai/v1/chat/completions`, default model `sarvam-105b-conversations`).
  - `POST /api/tts` → proxies to Sarvam Bulbul TTS (`https://api.sarvam.ai/text-to-speech`, default model `bulbul:v3`).
  - Serves static assets from `public/`.
- **Frontend (`public/index.html`)**
  - Screen 1: Home screen scaffold.
  - Screen 2: Swipe Stack scaffold referencing `note-100.png` and `note-10.png`.
- **Security**
  - API key is read from `.env` on the server only; `.env` is listed in `.gitignore`.

## Run Locally

```bash
npm start
```

Open `http://localhost:3000`.
