# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A voice-to-voice language tutor that runs on a phone (mainly iPhone) as an installable PWA. The phone handles speech both ways: the Web Speech API for recognition and `speechSynthesis` for speech. The Python server only proxies conversation turns to Claude, so the API key stays off the device. See README.md for the iPhone install and HTTPS-tunnel steps.

## Commands

```powershell
python -m venv .venv; .venv\Scripts\pip install -r requirements.txt
copy .env.example .env                              # set ANTHROPIC_API_KEY; APP_PASSCODE and TUTOR_MODEL optional
.venv\Scripts\python -m uvicorn server:app --host 0.0.0.0 --port 8000 --reload
node --check static/app.js                          # syntax check the front end
python tools/make_icons.py static/icons             # regenerate home-screen PNG icons (stdlib only)
```

There is no test suite or build step. The front end is plain static files served by FastAPI.

## Architecture

- Configuration: `server.py` calls `load_dotenv()` on the `.env` beside it before reading `ANTHROPIC_API_KEY`, `APP_PASSCODE` and `TUTOR_MODEL`. It loads with `override=True`, so `.env` values win over real environment variables; a deployed host has no `.env` and sets them directly. `.env.example` is the template, and `.env` is gitignored.
- `server.py`: FastAPI app. `POST /api/chat` takes the whole conversation (`history`) plus settings (target and native language, level, topic) on every call; the server keeps no state. It builds the system prompt from the settings and streams Claude's reply back as **plain text** (not SSE). It uses `client.beta.messages.stream` with `effort: "low"` for low latency and server-side refusal fallbacks (`fallbacks="default"` plus the `server-side-fallback-2026-07-01` beta). Once streaming has started, the HTTP status can't change, so failures are sent in-band as a line starting with `[error] `. An empty history becomes the hidden opener `(start)`.
- **Reply line protocol** (shared contract between the system prompt in `server.py` and `createStreamHandler` in `static/app.js`): a line starting with `[tip] ` is shown on screen but not spoken (corrections and translations in the learner's native language). `[error] ` lines come from the server and are never stored in history. Every other line is spoken. If you change the prompt's output format, update the parser too.
- `static/app.js`: streams the response, speaks each complete sentence as soon as it arrives (lines that begin with `[` wait until they are complete, since they may be tips), and keeps `history` in memory. Failed turns are popped from history. Settings persist in `localStorage`. The language list (`LANGUAGES`) maps display names, which are sent to Claude, to BCP-47 codes, which are used for recognition and voice selection.
- iOS constraints shape the client: speech synthesis must be unlocked inside a user gesture (`unlockSpeech()`), recognition runs with `continuous = false` (tap to start, tap to stop), and the mic needs HTTPS, so testing on a phone requires a tunnel or deployment.
- `static/manifest.webmanifest`, the `apple-*` meta tags in `index.html` and `static/icons/` make it installable via Safari → Add to Home Screen. There is deliberately no service worker, to avoid stale cached app code.
