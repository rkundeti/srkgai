# Voice Tutor

A voice-to-voice language tutor for your phone. You speak in the language you're learning, Claude answers out loud, and short correction tips appear on screen.

- **Phone app:** an installable web app (PWA) in `static/`. It uses the phone's built-in speech recognition and text-to-speech, so there is nothing to install from the App Store.
- **Server:** `server.py` (FastAPI). It keeps your Claude credentials off the phone and streams the tutor's replies, so speech starts before the whole answer has arrived.

## 1. Run the server (Windows, PowerShell)

```powershell
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
copy .env.example .env      # then open .env and fill in your values
.venv\Scripts\python -m uvicorn server:app --host 0.0.0.0 --port 8000
```

Open http://localhost:8000 in Chrome or Edge on the PC to try it.

Settings live in `.env` next to `server.py`. It's listed in `.gitignore`, so your key isn't committed. Values in `.env` override variables already set in the environment; on a hosting service with no `.env`, set them as environment variables. Restart the server after you edit `.env`.

| Variable | Default | Meaning |
|---|---|---|
| `ANTHROPIC_API_KEY` | none (required) | Claude API key |
| `APP_PASSCODE` | empty (no passcode) | When set, the app must send this passcode (entered under Settings) |
| `TUTOR_MODEL` | `claude-opus-5-5` | Claude model to use |

## 2. Open it on your iPhone

The microphone only works over **HTTPS**, so the phone can't use `http://<pc-ip>:8000` directly. For testing, run an HTTPS tunnel on the PC:

```powershell
winget install --id Cloudflare.cloudflared
cloudflared tunnel --url http://localhost:8000
```

It prints a `https://….trycloudflare.com` address. Open that address in **Safari** on the iPhone. The address changes each time you restart the tunnel, and it only works while the PC is on.

To use the app without your PC, deploy the server to any Python host with HTTPS (for example Render, Railway or Fly.io). The start command is `uvicorn server:app --host 0.0.0.0 --port $PORT`. Set `ANTHROPIC_API_KEY` and `APP_PASSCODE` as environment variables in the host's settings, not by uploading `.env`.

## 3. Install it on the home screen

In Safari: **Share** → **Add to Home Screen** → **Add**. It then opens full screen like a normal app.

iPhone tips:

- Voice input uses Apple's dictation. Turn on **Settings → Siri → Siri & Dictation** (or **Keyboard → Enable Dictation**). Allow microphone access when Safari asks.
- If the mic doesn't work in the home-screen app but does in Safari, open it in Safari instead. Some iOS versions limit speech recognition in home-screen apps. You can always type, and the tutor still speaks.
- For a better voice, go to **Settings → Accessibility → Spoken Content → Voices**, pick your language and download an "Enhanced" or "Premium" voice. The app prefers those voices automatically.
- Keep the ringer switch off silent mode if you can't hear the tutor.

## Using it

1. Tap **Settings** and choose the language to practice, your own language, your level and an optional topic.
2. Tap the mic. The tutor greets you.
3. Tap the mic, speak, then tap again when you're done. The tutor replies by voice.
4. Yellow notes are corrections and translations. They are shown on screen, not spoken. **▶ Hear again** repeats a reply.
