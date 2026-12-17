"use strict";

// Languages offered for practice. `code` is the BCP-47 tag used for both
// speech recognition and text-to-speech voice selection.
const LANGUAGES = [
  { name: "Spanish", code: "es-ES" },
  { name: "Spanish (Mexico)", code: "es-MX" },
  { name: "French", code: "fr-FR" },
  { name: "German", code: "de-DE" },
  { name: "Italian", code: "it-IT" },
  { name: "Portuguese (Brazil)", code: "pt-BR" },
  { name: "Dutch", code: "nl-NL" },
  { name: "Russian", code: "ru-RU" },
  { name: "Japanese", code: "ja-JP" },
  { name: "Korean", code: "ko-KR" },
  { name: "Mandarin Chinese", code: "zh-CN" },
  { name: "Hindi", code: "hi-IN" },
  { name: "Telugu", code: "te-IN" },
  { name: "Tamil", code: "ta-IN" },
  { name: "Arabic", code: "ar-SA" },
  { name: "English (US)", code: "en-US" },
];

const $ = (id) => document.getElementById(id);
const els = {
  chat: $("chat"),
  status: $("status"),
  interim: $("interim"),
  mic: $("micBtn"),
  settings: $("settings"),
  targetLang: $("targetLang"),
  nativeLang: $("nativeLang"),
  level: $("level"),
  topic: $("topic"),
  rate: $("rate"),
  passcode: $("passcode"),
  textForm: $("textForm"),
  textInput: $("textInput"),
};

// ---------- settings ----------

const SETTINGS_KEY = "voiceTutorSettings";
let settings = {
  targetCode: "es-ES",
  nativeLanguage: "English",
  level: "beginner",
  topic: "",
  rate: 0.9,
  passcode: "",
};

function loadSettings() {
  try {
    Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"));
  } catch { /* ignore corrupt storage */ }
  for (const lang of LANGUAGES) {
    els.targetLang.add(new Option(lang.name, lang.code));
  }
  els.targetLang.value = settings.targetCode;
  els.nativeLang.value = settings.nativeLanguage;
  els.level.value = settings.level;
  els.topic.value = settings.topic;
  els.rate.value = settings.rate;
  els.passcode.value = settings.passcode;
}

function saveSettings() {
  settings = {
    targetCode: els.targetLang.value,
    nativeLanguage: els.nativeLang.value.trim() || "English",
    level: els.level.value,
    topic: els.topic.value.trim(),
    rate: parseFloat(els.rate.value),
    passcode: els.passcode.value,
  };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

const targetLanguage = () =>
  (LANGUAGES.find((l) => l.code === settings.targetCode) || LANGUAGES[0]);

// ---------- conversation state ----------

let history = [];       // [{role, content}] sent to the server
let busy = false;       // a request to the tutor is in flight

function setStatus(text) { els.status.textContent = text; }

function clearChat() {
  els.chat.innerHTML = "";
}

function scrollToBottom() {
  els.chat.scrollTop = els.chat.scrollHeight;
}

function addLearnerBubble(text) {
  const div = document.createElement("div");
  div.className = "msg learner";
  div.textContent = text;
  els.chat.querySelector(".empty")?.remove();
  els.chat.appendChild(div);
  scrollToBottom();
}

function addErrorBubble(text) {
  const div = document.createElement("div");
  div.className = "msg error";
  div.textContent = text;
  els.chat.appendChild(div);
  scrollToBottom();
}

// A tutor bubble is built up while the reply streams in: spoken text and
// [tip] notes are appended in the order they arrive.
function createTutorBubble() {
  const div = document.createElement("div");
  div.className = "msg tutor";
  els.chat.querySelector(".empty")?.remove();
  els.chat.appendChild(div);
  let speechEl = null;
  const spoken = [];
  return {
    appendSpeech(text) {
      text = text.trim();
      if (!text) return;
      if (!speechEl) {
        speechEl = document.createElement("div");
        div.appendChild(speechEl);
      }
      speechEl.textContent += (speechEl.textContent ? " " : "") + text;
      spoken.push(text);
      scrollToBottom();
    },
    appendTip(text) {
      const tip = document.createElement("div");
      tip.className = "tip";
      tip.textContent = text;
      div.appendChild(tip);
      speechEl = null;
      scrollToBottom();
    },
    finish() {
      if (!spoken.length) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "replay";
      btn.textContent = "▶ Hear again";
      btn.addEventListener("click", () => {
        unlockSpeech();
        speechSynthesis.cancel();
        spoken.forEach(speak);
      });
      div.appendChild(btn);
      if (!div.childElementCount) div.remove();
    },
  };
}

// ---------- text-to-speech ----------

let voices = [];
let pendingUtterances = 0;
let speechUnlocked = false;

function refreshVoices() { voices = speechSynthesis.getVoices(); }
if ("speechSynthesis" in window) {
  refreshVoices();
  speechSynthesis.addEventListener?.("voiceschanged", refreshVoices);
}

function pickVoice(code) {
  const lower = code.toLowerCase();
  const base = lower.split("-")[0];
  const exact = voices.filter((v) => v.lang.toLowerCase().replace("_", "-") === lower);
  const sameLang = voices.filter((v) => v.lang.toLowerCase().startsWith(base));
  const pool = exact.length ? exact : sameLang;
  // Prefer higher-quality voices when the platform labels them.
  return pool.find((v) => /premium|enhanced|natural|google/i.test(v.name)) || pool[0] || null;
}

// iOS only allows speech after a user gesture; speaking an empty utterance
// inside the first tap unlocks it for the rest of the session.
function unlockSpeech() {
  if (speechUnlocked || !("speechSynthesis" in window)) return;
  speechSynthesis.speak(new SpeechSynthesisUtterance(""));
  speechUnlocked = true;
}

function speak(text) {
  if (!("speechSynthesis" in window) || !text.trim()) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = settings.targetCode;
  u.rate = settings.rate;
  const voice = pickVoice(settings.targetCode);
  if (voice) u.voice = voice;
  pendingUtterances++;
  setStatus("Tutor is speaking… tap the mic to answer");
  const done = () => {
    pendingUtterances = Math.max(0, pendingUtterances - 1);
    if (pendingUtterances === 0 && !busy && !listening) setStatus("Your turn: tap the mic");
  };
  u.onend = done;
  u.onerror = done;
  speechSynthesis.speak(u);
}

function stopSpeaking() {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  pendingUtterances = 0;
}

// ---------- talking to the tutor ----------

// Splits streamed text into lines: [tip] lines go on screen, everything else
// is shown and spoken. Complete sentences are spoken before the line ends so
// the tutor starts talking as soon as possible.
function createStreamHandler(bubble) {
  let lineBuf = "";
  let raw = "";
  let error = null;

  const handleLine = (line) => {
    const t = line.trim();
    if (!t) return;
    if (t.startsWith("[tip]")) bubble.appendTip(t.slice(5).trim());
    else if (t.startsWith("[error]")) error = t.slice(7).trim();
    else { bubble.appendSpeech(t); speak(t); }
  };

  return {
    feed(chunk) {
      raw += chunk;
      lineBuf += chunk;
      let nl;
      while ((nl = lineBuf.indexOf("\n")) >= 0) {
        handleLine(lineBuf.slice(0, nl));
        lineBuf = lineBuf.slice(nl + 1);
      }
      // Speak finished sentences of a line that is still arriving. Lines that
      // might be a [tip] or [error] wait until they are complete.
      const head = lineBuf.trimStart();
      if (!head || head.startsWith("[")) return;
      const enders = /[.!?…]["'»”)]*\s+|[。！？]/g;
      let end = -1, m;
      while ((m = enders.exec(lineBuf))) end = m.index + m[0].length;
      if (end > 0) {
        const sentence = lineBuf.slice(0, end);
        lineBuf = lineBuf.slice(end);
        bubble.appendSpeech(sentence);
        speak(sentence);
      }
    },
    finish() {
      handleLine(lineBuf);
      lineBuf = "";
      bubble.finish();
      const content = raw
        .split("\n")
        .filter((l) => !l.trim().startsWith("[error]"))
        .join("\n")
        .trim();
      return { content, error };
    },
  };
}

async function sendToTutor(userText, { hidden = false } = {}) {
  if (busy) return;
  busy = true;
  els.mic.disabled = true;
  stopSpeaking();
  if (!hidden) addLearnerBubble(userText);
  history.push({ role: "user", content: userText });
  setStatus("Tutor is thinking…");

  const bubble = createTutorBubble();
  const stream = createStreamHandler(bubble);
  let failure = null;

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-App-Passcode": settings.passcode,
      },
      body: JSON.stringify({
        target_language: targetLanguage().name,
        native_language: settings.nativeLanguage,
        level: settings.level,
        topic: settings.topic,
        history,
      }),
    });
    if (!res.ok) {
      let detail = `Server error (${res.status})`;
      try { detail = (await res.json()).detail || detail; } catch { /* not JSON */ }
      if (typeof detail !== "string") detail = `Server error (${res.status})`;
      throw new Error(detail);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      stream.feed(decoder.decode(value, { stream: true }));
    }
    stream.feed(decoder.decode());
  } catch (err) {
    failure = err.message || "Couldn't reach the server.";
  }

  const { content, error } = stream.finish();
  failure = failure || error;
  if (content && !error) {
    history.push({ role: "assistant", content });
  } else {
    // Drop the unanswered turn so the learner can simply try again.
    history.pop();
  }
  if (failure) {
    addErrorBubble(failure);
    setStatus("Something went wrong. Try again.");
  } else if (pendingUtterances === 0) {
    setStatus("Your turn: tap the mic");
  }
  busy = false;
  els.mic.disabled = false;
}

function startLesson() {
  stopSpeaking();
  history = [];
  clearChat();
  sendToTutor("(start)", { hidden: true });
}

// ---------- speech recognition ----------

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let listening = false;

function startListening() {
  if (!Recognition) {
    setStatus("Voice input isn't available in this browser. Use the keyboard's mic or type.");
    return;
  }
  stopSpeaking();
  let finalText = "";
  recognition = new Recognition();
  recognition.lang = settings.targetCode;
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event) => {
    let interim = "";
    finalText = "";
    for (const result of event.results) {
      if (result.isFinal) finalText += result[0].transcript;
      else interim += result[0].transcript;
    }
    els.interim.textContent = (finalText + " " + interim).trim();
  };
  recognition.onerror = (event) => {
    const messages = {
      "not-allowed": "Microphone access is blocked. Allow it in your browser settings.",
      "service-not-allowed": "Speech recognition is turned off. On iPhone, enable Siri & Dictation.",
      "no-speech": "I didn't hear anything. Tap the mic and try again.",
      "network": "Speech recognition needs an internet connection.",
      "language-not-supported": "Voice input doesn't support this language here. Try typing.",
    };
    if (event.error !== "aborted") setStatus(messages[event.error] || `Mic error: ${event.error}`);
  };
  recognition.onend = () => {
    listening = false;
    els.mic.classList.remove("listening");
    els.interim.textContent = "";
    const text = finalText.trim();
    if (text) sendToTutor(text);
    else if (!busy && els.status.textContent === "Listening… tap again when you're done") {
      setStatus("Your turn: tap the mic");
    }
  };

  try {
    recognition.start();
    listening = true;
    els.mic.classList.add("listening");
    setStatus("Listening… tap again when you're done");
  } catch (err) {
    setStatus("Couldn't start the microphone. Try again.");
  }
}

function stopListening() {
  if (recognition && listening) recognition.stop();
}

// ---------- wiring ----------

els.mic.addEventListener("click", () => {
  unlockSpeech();
  if (busy) return;
  if (listening) { stopListening(); return; }
  if (history.length === 0) { startLesson(); return; }
  startListening();
});

els.textForm.addEventListener("submit", (e) => {
  e.preventDefault();
  unlockSpeech();
  const text = els.textInput.value.trim();
  if (!text || busy) return;
  els.textInput.value = "";
  if (history.length === 0) clearChat();
  sendToTutor(text);
});

$("settingsBtn").addEventListener("click", () => {
  els.settings.hidden = !els.settings.hidden;
});

$("saveSettingsBtn").addEventListener("click", () => {
  unlockSpeech();
  saveSettings();
  els.settings.hidden = true;
  startLesson();
});

$("newLessonBtn").addEventListener("click", () => {
  unlockSpeech();
  if (busy) return;
  startLesson();
});

loadSettings();
if (!Recognition) {
  setStatus("Voice input isn't available here. You can still type, and the tutor will speak.");
}
