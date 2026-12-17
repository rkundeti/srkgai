import { Injectable } from '@angular/core';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

type ServerEvent =
  | { type: 'text'; text: string }
  | { type: 'error'; message: string }
  | { type: 'done' };

/** Streams Claude's reply from the backend (server-sent events over a POST). */
@Injectable({ providedIn: 'root' })
export class ChatService {
  async stream(
    messages: ChatMessage[],
    onText: (chunk: string) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages }),
      signal,
    });
    if (!res.ok || !res.body) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Server error ${res.status} ${detail}`);
    }

    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let sep: number;
      while ((sep = buffer.indexOf('\n\n')) !== -1) {
        const frame = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        const line = frame.split('\n').find((l) => l.startsWith('data: '));
        if (!line) continue;
        const event = JSON.parse(line.slice(6)) as ServerEvent;
        if (event.type === 'text') onText(event.text);
        else if (event.type === 'error') throw new Error(event.message);
      }
    }
  }
}
