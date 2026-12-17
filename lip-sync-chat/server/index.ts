import Anthropic from "@anthropic-ai/sdk";
import cors from "cors";
import express from "express";

// Credentials resolve from the environment: ANTHROPIC_API_KEY, or an `ant auth login` profile.
const client = new Anthropic();
const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

const SYSTEM_PROMPT = `You are a friendly talking avatar in a voice chat app. Your replies are read aloud by a
text-to-speech engine while an animated face lip-syncs them, so:
- Answer in plain conversational prose, usually 1-4 sentences unless the user asks for detail.
- Never use markdown, bullet points, code blocks, emojis, tables or URLs; spell things out as you would say them.`;

type ChatTurn = { role: "user" | "assistant"; content: string };

app.post("/api/chat", async (req, res) => {
  const history = req.body?.messages as ChatTurn[] | undefined;
  if (
    !Array.isArray(history) ||
    history.length === 0 ||
    !history.every((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
  ) {
    res.status(400).json({ error: "messages must be a non-empty array of {role, content}" });
    return;
  }

  // Server-sent events: one `data:` line per JSON event.
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  const send = (event: object) => res.write(`data: ${JSON.stringify(event)}\n\n`);

  const stream = client.beta.messages.stream({
    model: "claude-opus-5-5",
    max_tokens: 64000,
    system: SYSTEM_PROMPT,
    output_config: { effort: "low" }, // chat: fast replies
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default", // if a safety classifier declines, the API retries on a fallback model
    messages: history.map((m) => ({ role: m.role, content: m.content })),
  });

  req.on("close", () => stream.abort());

  try {
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        send({ type: "text", text: event.delta.text });
      }
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") {
      send({ type: "text", text: "Sorry, I can't help with that one." });
    }
    send({ type: "done" });
  } catch (error) {
    let message = "Something went wrong talking to Claude.";
    if (error instanceof Anthropic.CredentialsError || error instanceof Anthropic.AuthenticationError) {
      message = "Claude credentials are missing or invalid. Run `ant auth login` or set ANTHROPIC_API_KEY.";
    } else if (error instanceof Anthropic.RateLimitError) {
      message = "Rate limited by the Claude API. Try again in a moment.";
    } else if (error instanceof Anthropic.APIUserAbortError) {
      return; // client disconnected
    } else if (error instanceof Anthropic.APIError) {
      message = `Claude API error ${error.status}: ${error.message}`;
    }
    console.error(error);
    send({ type: "error", message });
  } finally {
    res.end();
  }
});

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`Lip-sync chat server on http://localhost:${port}`));
