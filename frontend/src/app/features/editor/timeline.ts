import {
  Component,
  ElementRef,
  ViewChild,
  computed,
  signal,
  inject,
  input,
  effect,
  ChangeDetectionStrategy,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Studio } from './studio';
import { Clip, State, lengthOf, clamp, range, conform } from './timeline-model';

@Component({
  selector: 'nc-peak',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<canvas #cv></canvas>',
})
export class Peak {
  @ViewChild('cv', { static: true }) cv!: ElementRef<HTMLCanvasElement>;
  data = input<number[]>([]);
  source = input.required<Clip>();
  width = input.required<number>();
  constructor() {
    effect(() => {
      const c = this.source(),
        data = this.data(),
        w = Math.min(6000, Math.ceil(this.width()));
      const el = this.cv.nativeElement;
      el.width = w;
      el.height = 58;
      const g = el.getContext('2d')!;
      g.fillStyle = '#efffffb5';
      for (let i = 0; i < w; i++) {
        let a = 0;
        const n = (100 * (c.end - c.start)) / w;
        for (let k = 0; k < n; k += Math.max(1, n / 16))
          a = Math.max(a, data[Math.floor(c.start * 100 + i * n + k)] || 0);
        const h = Math.min(29, Math.max(1, a * 45));
        g.fillRect(i, 29 - h, 1, h * 2);
      }
    });
  }
}

@Component({
  selector: 'nc-timeline',
  standalone: true,
  imports: [FormsModule, Peak],
  templateUrl: './timeline.html',
})
export class Timeline {
  Math = Math;
  mix = ['mute', 'solo'] as const;

  // M4: Silence Remover bar state
  silenceOpen = signal(false);
  noiseDb = signal(-35);
  minSilence = signal(0.45);
  silencePad = signal(0.08);

  markerEdit(i: number) {
    const m = this.s.state().markers[i];
    const name = prompt('Rename marker or clear to delete', m.name);
    if (name === null) return;
    const color = name ? prompt('Marker color (#RRGGBB)', m.color) : null;
    this.s.change((d) => {
      if (!name) d.markers.splice(i, 1);
      else d.markers[i] = { ...m, name, color: color || m.color };
    });
  }

  s = inject(Studio);
  @ViewChild('rail') rail!: ElementRef<HTMLDivElement>;
  height = signal(310);
  zoom = signal(1);
  available = signal(900);
  waves = signal<Record<string, number[]>>({});
  scale = computed(() => (this.available() * this.zoom()) / this.s.duration());
  width = computed(() => this.available() * this.zoom());

  ticks = computed(() => {
    const step =
      [
        1 / this.s.state().fps,
        0.1,
        0.25,
        0.5,
        1,
        2,
        5,
        10,
        15,
        30,
        60,
        120,
        300,
        600,
        1800,
        3600,
        7200,
      ].find((i) => i * this.scale() >= 88) || 14400;
    return Array.from({ length: Math.ceil(this.s.duration() / step) }, (_, i) => i * step);
  });

  film = computed(
    () => 'url(' + this.s.api.baseUrl + '/projects/' + this.s.project()?.id + '/filmstrip)',
  );

  maxZoom = computed(() =>
    Math.min(1000, Math.max(10, (this.s.duration() * this.s.state().fps * 8) / this.available())),
  );

  /** Map detected source-time silences onto current V1 timeline coordinates for live red/amber preview */
  silenceOverlays = computed(() => {
    const spans = this.s.silences();
    if (!spans.length) return [];
    const out: { at: number; d: number }[] = [];
    for (const v of this.s.story()) {
      for (const sp of spans) {
        const lo = Math.max(sp.start, v.start);
        const hi = Math.min(sp.end, v.end);
        if (hi - lo > 0.02) {
          out.push({
            at: v.at + (lo - v.start) / v.speed,
            d: (hi - lo) / v.speed,
          });
        }
      }
    }
    return out;
  });

  silenceSaved = computed(() =>
    this.silenceOverlays().reduce((sum, item) => sum + item.d, 0),
  );

  tracks = ['V1', 'C1', 'A1', 'A2', 'A3'];
  tools = ['A', 'B', 'T'];
  observer?: ResizeObserver;
  private loaded = new Set<string>();

  constructor() {
    effect(() => {
      const p = this.s.project();
      if (!p) return;
      for (const [id, url] of [
        ['main', '/projects/' + p.id + '/waveform'],
        ...this.s
          .assets()
          .filter((a) => this.s.state().audio.some((c) => c.asset === a.id))
          .map((a) => [a.id, '/audio/' + a.id + '/waveform']),
      ]) {
        if (this.loaded.has(id)) continue;
        this.loaded.add(id);
        this.s
          .request(url)
          .then((data) => this.waves.update((w) => ({ ...w, [id]: data })))
          .catch(this.s.fail);
      }
    });
    effect(() => {
      const x = this.s.time() * this.scale(),
        r = this.rail?.nativeElement;
      if (r && this.s.playing() && (x > r.scrollLeft + r.clientWidth || x < r.scrollLeft))
        r.scrollLeft = Math.max(0, x - 80);
    });
  }

  toggleSilenceBar() {
    const next = !this.silenceOpen();
    this.silenceOpen.set(next);
    if (!next) {
      this.s.clearSilences();
    }
  }

  scanSilences() {
    void this.s.detectSilences(this.noiseDb(), this.minSilence(), this.silencePad());
  }

  applySilences() {
    this.s.applySilenceCuts();
  }

  ngAfterViewInit() {
    this.observer = new ResizeObserver(([e]) =>
      this.available.set(Math.max(1, e.contentRect.width)),
    );
    this.observer.observe(this.rail.nativeElement);
  }

  ngOnDestroy() {
    this.observer?.disconnect();
    this.end();
  }

  blocks = computed(() => {
    const data = this.s.state(),
      assets = this.s.assets();
    const item = (
      kind: string,
      i: number,
      at: number,
      d: number,
      row: number,
      label: string,
      c?: Clip,
    ) => ({ kind, i, at, d, row, label, c, key: kind + (c?.id || i) });
    return [
      ...this.s
        .story()
        .flatMap((c, i) => [
          item(
            'video',
            i,
            c.at,
            lengthOf(c),
            0,
            i + 1 + '  ' + this.s.project()?.name + '  ·  ' + c.speed + '×',
            c,
          ),
          item('original', i, c.at, lengthOf(c), 2, 'Source', c),
        ]),
      ...data.caps.map((c, i) => item('caps', i, c.start, c.end - c.start, 1, c.text)),
      ...data.audio.map((c, i) =>
        item(
          'audio',
          i,
          c.at,
          lengthOf(c),
          c.track + 1,
          assets.find((a) => a.id === c.asset)?.name || 'Missing',
          c,
        ),
      ),
    ];
  });

  drag?: (e: PointerEvent) => void;
  finish?: () => void;
  private pending = 0;

  move = (e: PointerEvent) => {
    cancelAnimationFrame(this.pending);
    this.pending = requestAnimationFrame(() => this.drag?.(e));
  };

  end = (e?: PointerEvent) => {
    cancelAnimationFrame(this.pending);
    if (e) this.drag?.(e);
    this.finish?.();
    this.drag = undefined;
    this.finish = undefined;
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.end);
    window.removeEventListener('pointercancel', this.end);
  };

  begin(e: PointerEvent, fn: (p: PointerEvent) => void, finish?: () => void) {
    e.preventDefault();
    e.stopPropagation();
    this.drag = fn;
    this.finish = finish;
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.end);
    window.addEventListener('pointercancel', this.end);
  }

  pos(e: MouseEvent) {
    const r = this.rail.nativeElement;
    return clamp(
      (e.clientX - r.getBoundingClientRect().left + r.scrollLeft) / this.scale(),
      0,
      this.s.duration(),
    );
  }

  resize(e: PointerEvent) {
    const h = this.height();
    this.begin(e, (p) =>
      this.height.set(clamp(h + e.clientY - p.clientY, 175, innerHeight * 0.65)),
    );
  }

  scrub(e: PointerEvent) {
    this.s.playing.set(false);
    this.s.seek(this.pos(e));
    this.begin(e, (p) => this.s.seek(this.pos(p)));
  }

  drop(e: DragEvent, row: number) {
    e.preventDefault();
    const a = this.s.assets().find((a) => a.id === e.dataTransfer?.getData('text/plain'));
    if (a) this.s.add(a, row === 4 ? 3 : 2, this.pos(e));
  }

  grab(e: PointerEvent, kind: string, i: number, edge: number) {
    this.s.select(kind, i);
    this.s.playing.set(false);
    if (this.s.tool() === 'B') {
      this.s.split(this.pos(e), { kind, index: i });
      return;
    }
    const old = this.s.state(),
      story = this.s.story(),
      px = this.scale(),
      step = this.s.frame(),
      duration = this.s.duration();
    const v = kind === 'video' || kind === 'original';
    const bounds = [
      this.s.time(),
      ...old.markers.map((m) => m.at),
      ...this.blocks()
        .filter((b) => b.kind === kind && b.i !== i)
        .flatMap((b) => [b.at, b.at + b.d]),
    ];
    const snap = (x: number) => {
      const n = bounds.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
      return this.s.snap() && Math.abs(n - x) * px < 7 ? n : Math.round(x / step) * step;
    };
    if (!edge && this.s.tool() === 'T') {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      edge = e.clientX < rect.left + rect.width / 2 ? -1 : 1;
    }
    let moved = false;
    this.begin(
      e,
      (p) => {
        if (!moved && Math.abs(p.clientX - e.clientX) < 3) return;
        moved = true;
        const delta = (p.clientX - e.clientX) / px;
        const s: State = { ...old };
        if (kind === 'caps') {
          const c = old.caps[i],
            d = c.end - c.start;
          const a =
            edge === 1
              ? c.start
              : clamp(snap(c.start + delta), 0, edge ? c.end - step : duration - d);
          const b =
            edge === -1
              ? c.end
              : edge === 1
                ? clamp(snap(c.end + delta), c.start + step, duration)
                : a + d;
          s.caps = old.caps.slice();
          s.caps[i] = range(c, a, b);
        } else {
          const clips = v ? (s.video = old.video.slice()) : (s.audio = old.audio.slice());
          const c = (clips[i] = { ...clips[i] }),
            at = v ? story[i].at : c.at;
          if (edge < 0) {
            const a = clamp(
              snap(at + delta) - at,
              Math.max(-c.start / c.speed, v ? -Infinity : -at),
              lengthOf(c) - step,
            );
            c.start += a * c.speed;
            if (!v) c.at = Math.max(0, c.at + a);
            c.start = Math.max(0, c.start);
          } else if (edge > 0)
            c.end = clamp(
              c.start + (snap(at + lengthOf(c) + delta) - at) * c.speed,
              Math.min(c.limit, c.start + step * c.speed),
              c.limit,
            );
          else if (v) {
            let j = story.findIndex((x) => this.pos(p) < x.until);
            if (j < 0) j = clips.length - 1;
            clips.splice(i, 1);
            clips.splice(j, 0, c);
            this.s.selected.set({ kind, index: j });
          } else c.at = clamp(snap(at + delta), 0, duration);
        }
        this.s.state.set(s);
      },
      () => {
        if (!moved) return;
        const s = { ...this.s.state() };
        if (v) conform(old, s);
        if (kind === 'caps') {
          const ref = s.caps[i];
          s.caps.sort((a, b) => a.start - b.start);
          this.s.selected.set({ kind, index: s.caps.indexOf(ref) });
        }
        this.s.state.set(s);
        this.s.record(old);
        this.s.seek(this.s.time());
      },
    );
  }

  toggle(i: number, k: 'mute' | 'solo') {
    this.s.change((d) => (d.tracks[i][k] = !d.tracks[i][k]));
  }
}