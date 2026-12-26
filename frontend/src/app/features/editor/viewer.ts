import { Component, ViewChild, ElementRef, inject, signal, HostListener } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Studio } from './studio';
import { CaptionStage } from './caption-stage';
import { ColorEngine } from './grade';
import { AudioEngine } from './audio-engine';
import { neutral, clamp, lengthOf } from './timeline-model';
@Component({
  selector: 'nc-viewer',
  standalone: true,
  imports: [FormsModule, CaptionStage],
  template: ` <div class="bar">
      <button (click)="s.guides.set(!s.guides())" [class.on]="s.guides()">Safe</button>
      <button (click)="s.bypass.set(!s.bypass())" [class.on]="s.bypass()">
        {{ s.bypass() ? 'Before' : 'Bypass' }}
      </button>
      <span class="spacer"></span><small>{{ s.state().aspect }} · {{ s.state().fps }} fps</small>
      <select aria-label="Viewer zoom" [ngModel]="size()" (ngModelChange)="size.set(+$event)">
        <option value="1">Fit</option>
        <option value=".5">50%</option>
        <option value="2">100%</option>
      </select>
      <button title="Fullscreen" class="material-symbols-outlined" (click)="stage.fullscreen()">
        fullscreen
      </button>
    </div>
    <div class="matte">
      <nc-stage
        #stage
        [style.width.%]="size() === 2 ? null : size() * 100"
        [style.height.%]="size() === 2 ? null : size() * 100"
        [style.width.px]="size() === 2 ? nativeWidth() : null"
        [style.height.px]="size() === 2 ? nativeWidth() / s.ratio() : null"
        [design]="s.state().style"
        [caption]="s.caption()"
        [time]="s.time()"
        [ratio]="s.ratio()"
        [guides]="s.guides()"
        (position)="s.patch($event)"
        (edit)="s.edit(s.active())"
      >
        <canvas #screen style="width:100%;height:100%" (click)="toggle()"></canvas>
      </nc-stage>
    </div>
    <div class="bar transport">
      <button title="Start" class="material-symbols-outlined" (click)="s.seek(0)">
        skip_previous</button
      ><button title="Previous frame" class="material-symbols-outlined" (click)="step(-1)">
        chevron_left
      </button>
      <button title="Play or pause" class="play material-symbols-outlined" (click)="toggle()">
        {{ s.playing() ? 'pause' : 'play_arrow' }}
      </button>
      <button title="Next frame" class="material-symbols-outlined" (click)="step(1)">
        chevron_right</button
      ><button title="End" class="material-symbols-outlined" (click)="s.seek(s.duration())">
        skip_next
      </button>
      <code>{{ s.stamp(s.time()) }}</code>
      <select aria-label="Playback rate" [ngModel]="s.rate()" (ngModelChange)="s.rate.set(+$event)">
        @for (r of [-2, -1, 0.5, 1, 1.5, 2, 4]; track r) {
          <option [value]="r">{{ r }}×</option>
        }
      </select>
      <div class="meters">
        @for (db of levels(); track $index) {
          <div>
            <i
              [style.width.%]="Math.min(100, Math.max(0, 100 + db * 1.6))"
              [class.clip]="db >= 0"
            ></i
            ><small>{{ db }} dB</small>
          </div>
        }
      </div>
    </div>`,
})
export class Viewer {
  s = inject(Studio);
  Math = Math;
  size = signal(1);
  levels = signal([-80, -80]);
  audio = new AudioEngine();
  @ViewChild('screen') screen!: ElementRef<HTMLCanvasElement>;
  private videos: HTMLVideoElement[] = [];
  private engine!: ColorEngine;
  private raf = 0;
  audition = false;
  private last = 0;
  private next = 0;
  private dirty = true;
  nativeWidth() {
    const r = this.s.ratio(),
      p = this.s.project()!;
    return Math.round(Math.min(p.width || 1280, (p.height || 720) * r));
  }
  ngAfterViewInit() {
    this.engine = new ColorEngine(this.screen.nativeElement);
    if (!this.engine.supported())
      this.s.error.set('Enable WebGL2 for graded preview. Export still applies the grade.');
    for (let i = 0; i < 2; i++) {
      const v = document.createElement('video');
      v.crossOrigin = 'anonymous';
      v.playsInline = true;
      v.preload = 'auto';
      v.onloadedmetadata = v.onloadeddata = v.onseeked = () => (this.dirty = true);
      v.onerror = () => this.s.error.set('Could not decode source video');
      v.src = this.s.project()!.video_url!;
      this.videos.push(v);
    }
    this.raf = requestAnimationFrame(this.loop);
  }
  toggle() {
    if (!this.s.playing()) {
      this.audio.start();
      if (this.s.time() >= this.s.duration()) this.s.seek(0);
      if (this.s.rate() < 0) this.s.rate.set(1);
    }
    this.s.playing.update((p) => !p);
  }
  shuttle(dir: number) {
    if (!dir) {
      this.s.playing.set(false);
      return;
    }
    this.audio.start();
    this.s.rate.set(
      this.s.playing() && Math.sign(this.s.rate()) === dir
        ? dir * Math.min(4, Math.abs(this.s.rate()) * 2)
        : dir,
    );
    this.s.playing.set(true);
  }
  step(n: number) {
    this.s.playing.set(false);
    this.s.seek(this.s.time() + n * this.s.frame());
  }
  private prev: unknown[] = [];
  loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const s = this.s,
      d = s.state(),
      dt = this.last ? (now - this.last) / 1000 : 0;
    this.last = now;
    if (s.playing()) {
      const t = s.time() + dt * s.rate();
      s.seek(t);
      if (this.audition && d.outPoint > d.inPoint && t >= d.outPoint) {
        s.seek(d.outPoint);
        s.playing.set(false);
        this.audition = false;
      }
      if (t <= 0 || t >= s.duration()) s.playing.set(false);
    }
    const t = Math.min(s.time(), Math.max(0, s.duration() - 0.001)),
      rate = s.rate(),
      play = s.playing() && rate > 0;
    const args = [d, t, play, rate, s.bypass(), s.scope(), s.tab(), this.size()];
    if (!this.dirty && !s.playing() && args.every((x, i) => x === this.prev[i])) return;
    this.prev = args;
    this.dirty = false;
    const r = s.ratio(),
      w = Math.max(2, Math.round(Math.min(1280, 960 * r, this.nativeWidth()))),
      h = Math.round(w / r);
    this.engine.size(w, h);
    const ctx = this.engine.ctx;
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, w, h);
    const story = s.story(),
      idx = Math.max(
        0,
        story.reduce((prev, c, j) => (c.at <= t ? j : prev), -1),
      );
    const top = story[idx],
      mix = top.overlap ? clamp((t - top.at) / top.overlap, 0, 1) : 1;
    for (let j = 0; j < 2; j++) {
      const i = idx % 2 === j ? idx : mix < 1 ? idx - 1 : idx + 1,
        v = this.videos[j],
        c = story[i];
      if (!c || i > idx) {
        v.pause();
        if (c && v.readyState >= 1 && !v.seeking && Math.abs(v.currentTime - c.start) > 0.02)
          v.currentTime = c.start;
        continue;
      }
      this.audio.sync(v, c, t - c.at, play, rate, d, i === idx ? mix : 1 - mix);
    }
    for (let i = mix < 1 ? idx - 1 : idx; i <= idx; i++) {
      const c = story[i],
        v = this.videos[i % 2];
      if (v.readyState < 2) continue;
      const k = Math.max(w / v.videoWidth, h / v.videoHeight) * c.zoom,
        u = t - c.at;
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate((c.rotate * Math.PI) / 180);
      ctx.scale(c.flipH ? -k : k, c.flipV ? -k : k);
      ctx.globalAlpha =
        c.opacity *
        (i === idx ? mix : 1) *
        clamp(
          Math.min(c.fadeIn ? u / c.fadeIn : 1, c.fadeOut ? (lengthOf(c) - u) / c.fadeOut : 1),
          0,
          1,
        );
      ctx.drawImage(v, -v.videoWidth / 2, -v.videoHeight / 2);
      ctx.restore();
    }
    this.audio.mix(d, t, play, rate, s.api.storageUrl);
    this.engine.render(s.bypass() ? neutral : d.grade, t);
    if (now >= this.next || !play) {
      this.next = now + 85;
      this.levels.set(play ? this.audio.levels() : [-80, -80]);
      const cv = document.querySelector<HTMLCanvasElement>('#scope');
      if (cv) this.engine.histogram(cv);
    }
  };
  ngOnDestroy() {
    cancelAnimationFrame(this.raf);
    for (const v of this.videos) {
      v.pause();
      v.removeAttribute('src');
    }
    this.audio.stop();
  }
}
