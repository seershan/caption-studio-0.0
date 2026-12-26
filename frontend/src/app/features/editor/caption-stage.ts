import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CaptionStyle } from '../../core/models/style.model';
import { CaptionSegment } from '../../core/models/caption.model';
import { measure, tokens } from './caption-layout';

@Component({
  selector: 'nc-stage',
  standalone: true,
  styles: [
    `
      :host {
        display: grid;
        place-items: center;
        width: 100%;
        height: 100%;
        min-height: 0;
        background: #000;
        border-radius: 0;
        overflow: hidden;
      }
      :host(:fullscreen) {
        height: 100vh;
        border-radius: 0;
      }
      .frame {
        position: relative;
        overflow: hidden;
        background: black;
      }
      .safe,
      .axis {
        position: absolute;
        pointer-events: none;
        z-index: 2;
      }
      .safe {
        border: 1px dashed #9fffeecc;
        border-radius: 6px;
        box-shadow: 0 0 0 2000px #04008a21;
      }
      .axis {
        background: #93eeff;
        box-shadow: 0 0 2px #100ac4;
        inset: 0;
      }
      .drag {
        position: absolute;
        cursor: grab;
        touch-action: none;
        user-select: none;
        color: white;
        transform: translate(-50%, -50%);
        outline-offset: 3px;
      }
      .drag:hover,
      .drag:focus-visible,
      .drag:active {
        outline: 1px solid #99eafa;
      }
      .drag:active {
        cursor: grabbing;
      }
      .word {
        position: absolute;
        white-space: pre;
        line-height: 1.25;
        transform: translate(-50%, -50%);
        paint-order: stroke fill;
        pointer-events: none;
      }
      .word span {
        display: inline-block;
      }
    `,
  ],
  template: `
    <div class="frame" [style.width.px]="fw()" [style.height.px]="fh()">
      <ng-content />
      @if (guides()) {
        <div class="safe" [style.inset]="ratio() < 1 ? '12% 15% 22% 7%' : '10% 5%'"></div>
      }
      @if (snapX()) {
        <div class="axis" style="left:50%;width:1px"></div>
      }
      @if (snapY()) {
        <div class="axis" style="top:50%;height:1px"></div>
      }
      @if (caption(); as cap) {
        @let s = design();
        @let box = layout();
        @let k = unit() * box.fit;
        <div
          class="drag"
          tabindex="0"
          role="button"
          aria-label="Move caption with arrow keys or press Enter to edit"
          (pointerdown)="begin($event)"
          (pointermove)="move($event)"
          (pointerup)="finish($event)"
          (pointercancel)="cancel()"
          (lostpointercapture)="cancel()"
          (keydown)="key($event)"
          (dblclick)="edit.emit()"
          [style.left.px]="center().x * fw()"
          [style.top.px]="center().y * fh()"
          [style.width.px]="box.width * unit()"
          [style.height.px]="box.height * unit()"
          [style.background]="s.showBackground ? rgba(s.bgColor, s.bgOpacity) : 'transparent'"
          [style.border-radius.px]="s.radius * k"
          [style.font-family]="s.fontFamily"
          [style.font-size.px]="s.fontSize * k"
          [style.letter-spacing.px]="s.spacing * k"
          [style.-webkit-text-stroke]="
            2 * s.strokeWidth * k + 'px ' + rgba(s.strokeColor, s.strokeOpacity)
          "
          [style.text-shadow]="
            s.shadow
              ? k * s.shadow + 'px ' + k * s.shadow + 'px 0 ' + rgba(s.shadowColor, s.shadowOpacity)
              : 'none'
          "
        >
          @for (w of words(); track $index) {
            @let active =
              !w.emphasis &&
              cap.words.length &&
              s.preset !== 'cinematic' &&
              time() >= w.start &&
              time() < w.end;
            @if (!cap.words.length || s.preset !== 'bold_kinetic' || time() >= w.start) {
              <div
                class="word"
                [style.opacity]="s.textOpacity"
                [style.left.px]="(box.width / 2 + box.points[$index][0]) * unit()"
                [style.top.px]="(box.height / 2 + box.points[$index][1]) * unit()"
              >
                <span
                  [class.animate-cap-pop]="active && s.preset === 'pop'"
                  [class.animate-cap-kinetic]="active && s.preset === 'bold_kinetic'"
                  [style.opacity]="s.preset === 'cinematic' ? fade(cap) : 1"
                  [style.transform]="
                    w.emphasis
                      ? 'scale(' + (s.emphasisScale || 1.12) + ')'
                      : active && s.preset === 'karaoke'
                        ? 'scale(1.12)'
                        : null
                  "
                  [style.color]="
                    w.emphasis
                      ? s.emphasisColor || '#FFCB45'
                      : active
                        ? s.highlightColor
                        : s.textColor
                  "
                  >{{ s.uppercase ? w.text.trim().toUpperCase() : w.text.trim() }}</span
                >
              </div>
            }
          }
        </div>
      }
    </div>
  `,
})
export class CaptionStage implements AfterViewInit, OnDestroy {
  caption = input.required<CaptionSegment | null>();
  design = input.required<CaptionStyle>();
  ratio = input.required<number>();
  guides = input(false);
  time = input.required<number>();
  position = output<{ x: number; y: number }>();
  edit = output<void>();
  private host = inject(ElementRef<HTMLElement>);
  private observer?: ResizeObserver;
  private size = signal({ w: 1, h: 1 });
  fw = computed(() => Math.min(this.size().w, this.size().h * this.ratio()));
  fh = computed(() => this.fw() / this.ratio());
  unit = computed(() => Math.min(this.fw(), this.fh()) / 480);
  words = computed(() => (this.caption() ? tokens(this.caption()!) : []));
  layout = computed(() =>
    this.caption()
      ? measure(this.caption()!, this.design(), this.ratio())
      : { width: 0, height: 0, fit: 1, points: [] as [number, number][] },
  );
  snapX = signal(false);
  snapY = signal(false);
  private draft = signal<{ x: number; y: number } | null>(null);
  center = computed(() => this.limit(this.draft() ?? this.design()));
  private origin?: { id: number; x: number; y: number; px: number; py: number };
  private frame = 0;

  fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void this.host.nativeElement.requestFullscreen();
  }
  ngAfterViewInit() {
    this.observer = new ResizeObserver(([e]) =>
      this.size.set({ w: e.contentRect.width, h: e.contentRect.height }),
    );
    this.observer.observe(this.host.nativeElement);
  }
  ngOnDestroy() {
    this.observer?.disconnect();
    this.cancel();
  }
  rgba(hex: string, a: number) {
    return (
      hex +
      Math.round(255 * a)
        .toString(16)
        .padStart(2, '0')
    );
  }
  fade(c: CaptionSegment) {
    return Math.max(0, Math.min(1, (this.time() - c.start) * 4, (c.end - this.time()) * 4));
  }
  private limit(p: { x: number; y: number }) {
    const dx = (this.layout().width * this.unit()) / (2 * this.fw());
    const dy = (this.layout().height * this.unit()) / (2 * this.fh());
    return { x: Math.max(dx, Math.min(1 - dx, p.x)), y: Math.max(dy, Math.min(1 - dy, p.y)) };
  }
  begin(e: PointerEvent) {
    if (e.button !== 0 || !e.isPrimary) return;
    const el = e.currentTarget as HTMLElement;
    el.focus({ preventScroll: true });
    el.setPointerCapture(e.pointerId);
    this.origin = { id: e.pointerId, ...this.center(), px: e.clientX, py: e.clientY };
  }
  private update(e: PointerEvent) {
    const o = this.origin;
    if (!o || o.id !== e.pointerId) return;
    const x = o.x + (e.clientX - o.px) / this.fw(),
      y = o.y + (e.clientY - o.py) / this.fh();
    this.snapX.set(!e.altKey && Math.abs(x - 0.5) * this.fw() < 7);
    this.snapY.set(!e.altKey && Math.abs(y - 0.5) * this.fh() < 7);
    this.draft.set(this.limit({ x: this.snapX() ? 0.5 : x, y: this.snapY() ? 0.5 : y }));
  }
  move(e: PointerEvent) {
    if (this.origin?.id !== e.pointerId) return;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.update(e));
  }
  finish(e: PointerEvent) {
    if (this.origin?.id !== e.pointerId) return;
    this.update(e);
    this.position.emit(this.center());
    this.cancel();
  }
  cancel() {
    cancelAnimationFrame(this.frame);
    this.origin = undefined;
    this.draft.set(null);
    this.snapX.set(false);
    this.snapY.set(false);
  }
  key(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      this.edit.emit();
      return;
    }
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    e.stopPropagation();
    const d = e.shiftKey ? 10 : 1;
    const { x, y } = this.center();
    this.position.emit(
      this.limit({
        x: x + (e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0) / this.fw(),
        y: y + (e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0) / this.fh(),
      }),
    );
  }
}
