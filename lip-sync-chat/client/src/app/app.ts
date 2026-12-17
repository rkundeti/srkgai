import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AvatarComponent } from './avatar.component';
import { ChatMessage, ChatService } from './chat.service';
import { SpeechService } from './speech.service';

// Minimal typing for the (prefixed) Web Speech recognition API.
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
};
const RecognitionCtor: (new () => Recognition) | undefined =
  (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;

@Component({
  selector: 'app-root',
  imports: [AvatarComponent, FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly speech = inject(SpeechService);
  private readonly chat = inject(ChatService);
  private readonly log = viewChild<ElementRef<HTMLElement>>('log');

  protected readonly messages = signal<ChatMessage[]>([]);
  protected readonly draft = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly listening = signal(false);
  protected readonly canListen = !!RecognitionCtor;

  private abort?: AbortController;
  private recognition?: Recognition;

  async send(): Promise<void> {
    const text = this.draft().trim();
    if (!text || this.busy()) return;
    this.draft.set('');
    this.error.set('');
    this.speech.stop();

    const history: ChatMessage[] = [...this.messages(), { role: 'user', content: text }];
    this.messages.set([...history, { role: 'assistant', content: '' }]);
    this.busy.set(true);
    this.scroll();

    // Speak completed sentences as soon as they stream in.
    let pending = '';
    const flushSentences = (final: boolean) => {
      const re = /[^.!?\n]+[.!?]+["')\]]*\s+|[^\n]+\n+/g;
      let m: RegExpExecArray | null;
      let consumed = 0;
      while ((m = re.exec(pending))) {
        if (m.index !== consumed) break;
        this.speech.enqueue(m[0]);
        consumed = re.lastIndex;
      }
      pending = pending.slice(consumed);
      if (final && pending.trim()) {
        this.speech.enqueue(pending);
        pending = '';
      }
    };

    this.abort = new AbortController();
    try {
      await this.chat.stream(
        history,
        (chunk) => {
          pending += chunk;
          flushSentences(false);
          this.messages.update((list) => {
            const copy = [...list];
            const last = copy[copy.length - 1];
            copy[copy.length - 1] = { ...last, content: last.content + chunk };
            return copy;
          });
          this.scroll();
        },
        this.abort.signal,
      );
      flushSentences(true);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        this.error.set((e as Error).message);
        // Drop the empty assistant bubble if nothing arrived.
        this.messages.update((list) =>
          list[list.length - 1]?.content ? list : list.slice(0, -1),
        );
      }
    } finally {
      this.busy.set(false);
    }
  }

  stopAll(): void {
    this.abort?.abort();
    this.speech.stop();
  }

  clear(): void {
    this.stopAll();
    this.messages.set([]);
    this.error.set('');
  }

  replay(text: string): void {
    this.speech.stop();
    for (const s of text.match(/[^.!?\n]+[.!?]*\s*/g) ?? [text]) this.speech.enqueue(s);
  }

  toggleMic(): void {
    if (!RecognitionCtor) return;
    if (this.listening()) {
      this.recognition?.stop();
      return;
    }
    this.speech.stop();
    const r = new RecognitionCtor();
    r.lang = this.speech.voices().find((v) => v.name === this.speech.voiceName())?.lang ?? 'en-US';
    r.interimResults = true;
    r.onresult = (e) => {
      const transcript = Array.from(e.results)
        .map((res) => res[0].transcript)
        .join('');
      this.draft.set(transcript);
    };
    r.onend = () => {
      this.listening.set(false);
      if (this.draft().trim()) this.send();
    };
    r.onerror = () => this.listening.set(false);
    this.recognition = r;
    this.listening.set(true);
    r.start();
  }

  onKey(e: KeyboardEvent): void {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      this.send();
    }
  }

  private scroll(): void {
    queueMicrotask(() => {
      const el = this.log()?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }
}
