import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DEFAULT_AVATAR_URL, DEFAULT_MOUTH } from './default-avatar';
import { MouthPose } from './lip-sync';
import { SpeechService } from './speech.service';

interface MouthSpot {
  /** Center of the mouth as fractions of image width / height. */
  x: number;
  y: number;
  /** Mouth width as a fraction of image width. */
  width: number;
}

const STORAGE_KEY = 'lipsync.avatar';
const CANVAS_SIZE = 512;

/**
 * Draws the avatar on a canvas and animates its mouth: the area below the lips
 * (the "jaw") is shifted down with a feathered mask, revealing a mouth interior.
 */
@Component({
  selector: 'app-avatar',
  template: `
    <div class="stage" [class.calibrating]="calibrating()">
      <canvas
        #canvas
        [width]="size"
        [height]="size"
        (pointerdown)="onPointer($event)"
        (pointermove)="onPointerMove($event)"
      ></canvas>
      @if (calibrating()) {
        <div class="hint">Click the center of the mouth, then adjust the width</div>
      }
    </div>

    <div class="controls">
      <label class="btn primary">
        Upload avatar
        <input type="file" accept="image/*" (change)="onFile($event)" hidden />
      </label>
      <button class="btn" (click)="calibrating.set(!calibrating())">
        {{ calibrating() ? 'Done' : 'Adjust mouth' }}
      </button>
      <button class="btn" (click)="resetAvatar()">Default avatar</button>
    </div>

    @if (calibrating()) {
      <div class="controls">
        <label class="slider">
          Mouth width
          <input
            type="range"
            min="0.04"
            max="0.45"
            step="0.005"
            [value]="mouth().width"
            (input)="setWidth($event)"
          />
        </label>
        <button class="btn" (mousedown)="preview.set(true)" (mouseup)="preview.set(false)" (mouseleave)="preview.set(false)">
          Hold to preview open
        </button>
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 12px; align-items: center; }
    .stage { position: relative; width: 100%; max-width: 512px; aspect-ratio: 1; }
    canvas { width: 100%; height: 100%; border-radius: 18px; background: #111827; box-shadow: 0 10px 30px #0006; display: block; }
    .calibrating canvas { cursor: crosshair; }
    .hint { position: absolute; top: 10px; left: 50%; transform: translateX(-50%); background: #000a; color: #fff;
            padding: 6px 12px; border-radius: 999px; font-size: 13px; white-space: nowrap; pointer-events: none; }
    .controls { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; align-items: center; }
    .slider { display: flex; gap: 8px; align-items: center; font-size: 14px; color: #cbd5e1; }
  `,
})
export class AvatarComponent implements AfterViewInit, OnDestroy {
  private readonly speech = inject(SpeechService);
  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  readonly size = CANVAS_SIZE;
  readonly calibrating = signal(false);
  readonly preview = signal(false);
  readonly mouth = signal<MouthSpot>({ ...DEFAULT_MOUTH });

  private image = new Image();
  private imageUrl = DEFAULT_AVATAR_URL;
  private jaw = document.createElement('canvas');
  private frame = 0;
  private last = performance.now();
  private dragging = false;

  ngAfterViewInit(): void {
    this.restore();
    this.loadImage(this.imageUrl);
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      let pose = this.speech.tracker.update(dt);
      if (this.preview()) pose = { open: 1, wide: 0.7 };
      this.draw(pose);
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.frame);
  }

  onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    // Downscale large photos so they fit comfortably in localStorage.
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 768;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        const url = c.toDataURL('image/jpeg', 0.9);
        // A typical portrait has the mouth a bit below center; the user fine-tunes it.
        this.mouth.set({ x: 0.5, y: 0.68, width: 0.16 });
        this.loadImage(url);
        this.calibrating.set(true);
        this.persist();
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  }

  resetAvatar(): void {
    this.mouth.set({ ...DEFAULT_MOUTH });
    this.loadImage(DEFAULT_AVATAR_URL);
    this.calibrating.set(false);
    localStorage.removeItem(STORAGE_KEY);
  }

  setWidth(event: Event): void {
    const width = Number((event.target as HTMLInputElement).value);
    this.mouth.update((m) => ({ ...m, width }));
    this.persist();
  }

  onPointer(event: PointerEvent): void {
    if (!this.calibrating()) return;
    this.dragging = true;
    const stop = () => {
      this.dragging = false;
      this.persist();
      window.removeEventListener('pointerup', stop);
    };
    window.addEventListener('pointerup', stop);
    this.moveMouthTo(event);
  }

  onPointerMove(event: PointerEvent): void {
    if (this.calibrating() && this.dragging) this.moveMouthTo(event);
  }

  private moveMouthTo(event: PointerEvent): void {
    const canvas = this.canvasRef().nativeElement;
    const rect = canvas.getBoundingClientRect();
    const cx = ((event.clientX - rect.left) / rect.width) * this.size;
    const cy = ((event.clientY - rect.top) / rect.height) * this.size;
    const f = this.fit();
    if (!f) return;
    this.mouth.update((m) => ({
      ...m,
      x: Math.min(1, Math.max(0, (cx - f.dx) / f.dw)),
      y: Math.min(1, Math.max(0, (cy - f.dy) / f.dh)),
    }));
  }

  private loadImage(url: string): void {
    this.imageUrl = url;
    const img = new Image();
    img.onload = () => (this.image = img);
    img.src = url;
  }

  private persist(): void {
    if (this.imageUrl === DEFAULT_AVATAR_URL) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ url: this.imageUrl, mouth: this.mouth() }));
    } catch {
      // Storage full: the avatar still works for this session.
    }
  }

  private restore(): void {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      if (saved?.url && saved?.mouth) {
        this.imageUrl = saved.url;
        this.mouth.set(saved.mouth);
      }
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }

  /** Where the image sits inside the square canvas ("contain" fit). */
  private fit() {
    const img = this.image;
    if (!img.complete || !img.naturalWidth) return null;
    const scale = Math.min(this.size / img.naturalWidth, this.size / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    return { scale, dw, dh, dx: (this.size - dw) / 2, dy: (this.size - dh) / 2 };
  }

  private draw(pose: MouthPose): void {
    const ctx = this.canvasRef().nativeElement.getContext('2d')!;
    ctx.clearRect(0, 0, this.size, this.size);
    const f = this.fit();
    if (!f) return;
    const img = this.image;
    ctx.drawImage(img, f.dx, f.dy, f.dw, f.dh);

    const m = this.mouth();
    const mx = f.dx + m.x * f.dw;
    const my = f.dy + m.y * f.dh;
    const W = m.width * f.dw;
    const drop = pose.open * W * 0.42;

    if (drop > 0.6) {
      // Mouth interior with a hint of upper teeth.
      const rx = (W / 2) * (0.55 + 0.45 * pose.wide);
      const ry = drop / 2 + 1;
      const cy = my + drop / 2;
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(mx, cy, rx, ry, 0, 0, Math.PI * 2);
      const g = ctx.createRadialGradient(mx, cy, 0, mx, cy, rx);
      g.addColorStop(0, '#2a0507');
      g.addColorStop(1, '#5a1a1c');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = '#f2ede6';
      ctx.fillRect(mx - rx, my - 2, rx * 2, Math.min(drop * 0.28, W * 0.08) + 2);
      ctx.restore();

      // Lower jaw: the region under the lips, shifted down and feathered into the face.
      const jw = W * 2.2;
      const jh = W * 1.5;
      const x0 = mx - jw / 2;
      this.jaw.width = Math.ceil(jw);
      this.jaw.height = Math.ceil(jh);
      const j = this.jaw.getContext('2d')!;
      j.clearRect(0, 0, jw, jh);
      j.globalCompositeOperation = 'source-over';
      j.drawImage(
        img,
        (x0 - f.dx) / f.scale,
        (my - f.dy) / f.scale,
        jw / f.scale,
        jh / f.scale,
        0,
        0,
        jw,
        jh,
      );
      j.globalCompositeOperation = 'destination-in';
      j.save();
      j.translate(jw / 2, W * 0.5);
      j.scale(1.1, 0.95);
      const mask = j.createRadialGradient(0, 0, 0, 0, 0, W);
      mask.addColorStop(0, 'rgba(0,0,0,1)');
      mask.addColorStop(0.72, 'rgba(0,0,0,1)');
      mask.addColorStop(1, 'rgba(0,0,0,0)');
      j.fillStyle = mask;
      j.fillRect(-jw, -jh, jw * 2, jh * 2);
      j.restore();
      ctx.drawImage(this.jaw, x0, my + drop);
    }

    if (this.calibrating()) {
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(mx, my, W / 2, W * 0.18, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}
