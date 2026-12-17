import { Injectable, signal } from '@angular/core';
import { LipSyncTracker } from './lip-sync';

/**
 * Speaks text with the browser's Web Speech API, one sentence at a time, and
 * drives the LipSyncTracker so the avatar's mouth follows along. When muted,
 * the mouth still animates on a timer so the avatar "talks" silently.
 */
@Injectable({ providedIn: 'root' })
export class SpeechService {
  readonly tracker = new LipSyncTracker();
  readonly voices = signal<SpeechSynthesisVoice[]>([]);
  readonly voiceName = signal<string>('');
  readonly rate = signal(1);
  readonly muted = signal(false);
  readonly speaking = signal(false);

  private queue: string[] = [];
  private busy = false;
  private silentTimer: ReturnType<typeof setTimeout> | undefined;
  private generation = 0;
  readonly supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  constructor() {
    if (!this.supported) return;
    const load = () => {
      const list = speechSynthesis.getVoices();
      this.voices.set(list);
      if (!this.voiceName() && list.length) {
        const preferred =
          list.find((v) => v.default && v.lang.startsWith('en')) ??
          list.find((v) => v.lang.startsWith('en')) ??
          list[0];
        this.voiceName.set(preferred.name);
      }
    };
    load();
    speechSynthesis.addEventListener('voiceschanged', load);
  }

  enqueue(text: string): void {
    const clean = text.replace(/[*_#`>]/g, '').trim();
    if (!clean) return;
    this.queue.push(clean);
    this.speaking.set(true);
    if (!this.busy) this.next();
  }

  stop(): void {
    this.generation++;
    this.queue = [];
    this.busy = false;
    clearTimeout(this.silentTimer);
    if (this.supported) speechSynthesis.cancel();
    this.tracker.stop();
    this.speaking.set(false);
  }

  private next(): void {
    const text = this.queue.shift();
    if (text === undefined) {
      this.busy = false;
      this.tracker.stop();
      this.speaking.set(false);
      return;
    }
    this.busy = true;
    this.tracker.rate = this.rate();
    const gen = this.generation;
    const done = () => {
      if (gen !== this.generation) return;
      this.tracker.stop();
      this.next();
    };

    if (this.muted() || !this.supported) {
      this.tracker.start(text);
      const ms = (text.length / (this.tracker.baseCps * this.rate())) * 1000 + 150;
      this.silentTimer = setTimeout(done, ms);
      return;
    }

    const u = new SpeechSynthesisUtterance(text);
    const voice = this.voices().find((v) => v.name === this.voiceName());
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    }
    u.rate = this.rate();
    u.onstart = () => this.tracker.start(text);
    u.onboundary = (e) => {
      if (e.name === 'word') this.tracker.boundary(e.charIndex, e.charLength || undefined);
    };
    u.onend = done;
    u.onerror = done;
    speechSynthesis.speak(u);
  }
}
