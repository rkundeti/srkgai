# Lip Sync Chat

An Angular app where an avatar (your uploaded photo or a built-in cartoon) answers your questions out loud,
with its mouth animated in sync with the speech. Answers come from Claude (`claude-opus-5-5`).

- `client/` — Angular 20 app (avatar canvas + lip-sync, chat UI, voice in/out)
- `server/` — Node/Express proxy that streams Claude replies, so your credentials never reach the browser

## Run

1. Credentials (once): `ant auth login`, or set `ANTHROPIC_API_KEY` in the server's environment.
2. Server: `cd server && npm start` (http://localhost:3000)
3. Client: `cd client && npm start`, then open http://localhost:4200 (`/api` is proxied to the server)

## How it works

- Claude's reply streams over server-sent events; each finished sentence is handed to the browser's
  speech synthesis immediately, so the avatar starts talking before the full answer arrives.
- Each character maps to a mouth shape (jaw opening + lip width). A cursor runs through the sentence at the
  voice's speed and snaps to the real position on every word-boundary event from the speech engine.
- The mouth effect: the area below the lips is shifted down with a feathered mask, revealing a mouth interior.
  After uploading a photo, click **Adjust mouth**, click/drag the mouth center and set its width.
  The avatar and mouth position are saved in localStorage.
- Mic input (🎤) uses the browser's speech recognition where available (Chrome, Edge).
