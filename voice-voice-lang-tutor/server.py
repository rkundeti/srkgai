"""Voice-to-voice language tutor: FastAPI backend.

Serves the PWA from ./static and proxies tutor turns to Claude, streaming
plain text back so the phone can start speaking before the reply is done.
"""

import logging
import os
import secrets
from pathlib import Path
from typing import Literal

import anthropic
from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

# Read settings from .env next to this file, whatever the working directory.
# Values in .env override variables already set in the environment; a host
# with no .env (e.g. a deployment) uses its environment variables as-is.
load_dotenv()

MODEL = os.environ.get("TUTOR_MODEL", "claude-opus-5-5")
PASSCODE = os.environ.get("APP_PASSCODE", "")
MAX_TURNS = 40  # history sent to Claude is trimmed to the most recent turns
STATIC_DIR = Path(__file__).parent / "static"

logger = logging.getLogger("tutor")
client = anthropic.AsyncAnthropic()
app = FastAPI(title="Voice Language Tutor")


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class ChatRequest(BaseModel):
    target_language: str = Field(max_length=60)
    native_language: str = Field(default="English", max_length=60)
    level: Literal["beginner", "intermediate", "advanced"] = "beginner"
    topic: str = Field(default="", max_length=200)
    history: list[Turn] = Field(default_factory=list, max_length=200)


def build_system_prompt(req: ChatRequest) -> str:
    topic = (
        req.topic.strip()
        or "everyday conversation; pick something friendly and practical"
    )
    beginner_note = (
        f"Because the learner is a beginner, after your reply add a [tip] line with the "
        f"{req.native_language} translation of what you said. Use very simple words and short sentences."
        if req.level == "beginner"
        else ""
    )
    return f"""You are a warm, patient {req.target_language} conversation tutor. The learner speaks {req.native_language} natively and is at {req.level} level. You are talking out loud: your words are read aloud by text-to-speech and the learner answers by voice, so their messages are speech-recognition transcripts that may contain recognition errors - don't treat obvious transcription glitches as grammar mistakes.

Conversation topic: {topic}.

How to reply:
- Speak in {req.target_language}. Keep each reply to one to three short sentences and usually end with a question that keeps the learner talking.
- If the learner made a real mistake (grammar, word choice, or used {req.native_language} because they didn't know a word), start with one line beginning with "[tip] " that gives the corrected sentence and a very short explanation in {req.native_language}. Only correct the most important mistake. Skip the tip when there is nothing worth correcting.
- {beginner_note}
- Lines starting with "[tip] " are shown on screen and not spoken; every other line is spoken. Put each [tip] on its own line.
- Plain text only: no markdown, bullet points, emoji, or stage directions, since everything else is read aloud.
- If the learner asks a question about the language in {req.native_language}, answer it briefly in a [tip] line, then continue the conversation in {req.target_language}.
- When the message is exactly "(start)", greet the learner and open the conversation on the topic."""


def check_passcode(passcode: str | None) -> None:
    if PASSCODE and not secrets.compare_digest(passcode or "", PASSCODE):
        raise HTTPException(status_code=401, detail="Wrong or missing passcode")


@app.post("/api/chat")
async def chat(req: ChatRequest, x_app_passcode: str | None = Header(default=None)):
    check_passcode(x_app_passcode)

    history = [t.model_dump() for t in req.history][-MAX_TURNS:]
    # The API needs the conversation to start with a user turn.
    while history and history[0]["role"] != "user":
        history.pop(0)
    if not history:
        history = [{"role": "user", "content": "(start)"}]
    if history[-1]["role"] != "user":
        raise HTTPException(
            status_code=400, detail="The last turn must be from the user"
        )

    async def generate():
        try:
            async with client.beta.messages.stream(
                model=MODEL,
                max_tokens=2000,
                system=build_system_prompt(req),
                messages=history,
                # Chat turns are short and latency-sensitive, so keep thinking light.
                output_config={"effort": "low"},
                # On a safety decline, let the API retry on a fallback model.
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
            ) as stream:
                async for text in stream.text_stream:
                    yield text
                final = await stream.get_final_message()
            if final.stop_reason == "refusal":
                yield "\n[error] The tutor couldn't answer that. Try saying something else.\n"
        except anthropic.AuthenticationError:
            yield "\n[error] The server's Claude credentials are missing or invalid.\n"
        except anthropic.RateLimitError:
            yield "\n[error] Too many requests right now. Wait a moment and try again.\n"
        except anthropic.APIStatusError as e:
            yield f"\n[error] Claude API error ({e.status_code}).\n"
        except anthropic.APIConnectionError:
            yield "\n[error] The server couldn't reach Claude. Check its internet connection.\n"
        except Exception as e:  # headers are already sent, so report in-band
            logger.exception("Tutor request failed")
            if isinstance(e, TypeError) and "authentication" in str(e):
                yield "\n[error] The server has no Claude credentials. Set ANTHROPIC_API_KEY and restart it.\n"
            else:
                yield "\n[error] Unexpected server error. Check the server log.\n"

    return StreamingResponse(
        generate(),
        media_type="text/plain; charset=utf-8",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


@app.get("/api/health")
async def health():
    return {"ok": True, "model": MODEL, "passcode_required": bool(PASSCODE)}


@app.get("/")
async def index():
    return FileResponse(STATIC_DIR / "index.html")


app.mount("/", StaticFiles(directory=STATIC_DIR), name="static")

# use http://localhost:8000/docs to test
