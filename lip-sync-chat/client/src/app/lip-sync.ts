/** Mouth pose: how far the jaw is open and how wide the lips are, both 0..1. */
export interface MouthPose {
  open: number;
  wide: number;
}

export const REST: MouthPose = { open: 0, wide: 0.5 };

const VISEMES: Record<string, MouthPose> = {
  a: { open: 0.95, wide: 0.7 },
  e: { open: 0.55, wide: 0.85 },
  i: { open: 0.35, wide: 0.9 },
  y: { open: 0.35, wide: 0.8 },
  o: { open: 0.75, wide: 0.35 },
  u: { open: 0.4, wide: 0.25 },
  w: { open: 0.2, wide: 0.25 },
  m: { open: 0, wide: 0.55 },
  b: { open: 0, wide: 0.55 },
  p: { open: 0, wide: 0.55 },
  f: { open: 0.12, wide: 0.7 },
  v: { open: 0.12, wide: 0.7 },
  r: { open: 0.3, wide: 0.4 },
  l: { open: 0.3, wide: 0.6 },
  t: { open: 0.25, wide: 0.65 },
  d: { open: 0.25, wide: 0.65 },
  n: { open: 0.25, wide: 0.6 },
  s: { open: 0.15, wide: 0.85 },
  z: { open: 0.15, wide: 0.85 },
  c: { open: 0.2, wide: 0.8 },
  x: { open: 0.2, wide: 0.8 },
  k: { open: 0.4, wide: 0.6 },
  g: { open: 0.4, wide: 0.6 },
  h: { open: 0.45, wide: 0.6 },
  q: { open: 0.35, wide: 0.4 },
  j: { open: 0.3, wide: 0.5 },
};

for (let d = 0; d <= 9; d++) VISEMES[String(d)] = { open: 0.5, wide: 0.6 };

export function poseForChar(ch: string | undefined): MouthPose {
  if (!ch) return REST;
  return VISEMES[ch.toLowerCase()] ?? REST;
}

/**
 * Tracks which character of the utterance being spoken is "under the mouth".
 * The cursor advances at an estimated speaking speed, and snaps to the real
 * position whenever the speech engine reports a word boundary.
 */
export class LipSyncTracker {
  private text = '';
  private cursor = 0;
  private wordEnd = Infinity;
  private boundariesSeen = false;
  private pose: MouthPose = { ...REST };
  active = false;

  /** Characters per second at rate 1.0 (typical TTS voices speak ~13-16 cps). */
  baseCps = 14;
  rate = 1;

  start(text: string): void {
    this.text = text;
    this.cursor = 0;
    this.wordEnd = Infinity;
    this.boundariesSeen = false;
    this.active = true;
  }

  boundary(charIndex: number, charLength?: number): void {
    this.boundariesSeen = true;
    this.cursor = charIndex;
    const len = charLength ?? (this.text.slice(charIndex).search(/[\s,.!?;:]/) + 1 || this.text.length - charIndex);
    this.wordEnd = charIndex + Math.max(1, len);
  }

  stop(): void {
    this.active = false;
  }

  /** Advance by dt seconds and return the smoothed mouth pose for this frame. */
  update(dt: number): MouthPose {
    let target = REST;
    if (this.active) {
      this.cursor += dt * this.baseCps * this.rate;
      // When the engine gives word boundaries, don't run ahead into the next word:
      // rest the mouth at the word's end until the next boundary arrives.
      if (this.boundariesSeen && this.cursor > this.wordEnd) this.cursor = this.wordEnd;
      const ch = this.text[Math.floor(this.cursor)];
      target = poseForChar(ch);
      // Small natural variation so repeated vowels don't look robotic.
      const jitter = 0.9 + 0.1 * Math.sin(performance.now() / 70);
      target = { open: target.open * jitter, wide: target.wide };
    }
    // Exponential smoothing, frame-rate independent.
    const k = 1 - Math.exp(-dt * 22);
    this.pose.open += (target.open - this.pose.open) * k;
    this.pose.wide += (target.wide - this.pose.wide) * k;
    return this.pose;
  }
}
