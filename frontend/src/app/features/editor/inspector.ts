import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CaptionStyle, PRESET_DEFAULTS } from '../../core/models/style.model';
import { FontLibrary } from './font-library';
import { Studio } from './studio';
import { looks, neutral, starters, painted, State, Clip } from './timeline-model';
import { measure } from './caption-layout';
import { cube } from './grade';
import { ExportService } from '../../core/services/export.service';
import { JobStatus } from '../../core/models/caption.model';
@Component({
  selector: 'nc-inspector',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './inspector.html',
})
export class Inspector {
  s = inject(Studio);
  service = inject(ExportService);
  tabs = ['Caption', 'Color', 'Video', 'Audio', 'Export'];
  icons = ['subtitles', 'palette', 'movie', 'volume_up', 'ios_share'];
  style = computed(() => this.s.state().style);
  patchStyle = (p: Partial<CaptionStyle>) => this.s.patch(p);
  isRendering = signal(false);
  job = signal<JobStatus | null>(null);
  colors = [
    'textColor',
    'highlightColor',
    'strokeColor',
    'shadowColor',
    'bgColor',
    'emphasisColor',
  ] as const;
  starters = Object.entries(starters);
  looks = Object.keys(looks);
  animations = Object.values(PRESET_DEFAULTS);
  videoFields = [
    ['speed', 0.25, 4, 0.05],
    ['zoom', 1, 3, 0.01],
    ['rotate', -180, 180, 1],
    ['opacity', 0, 1, 0.01],
    ['fadeIn', 0, 5, 0.05],
    ['fadeOut', 0, 5, 0.05],
    ['dissolve', 0, 3, 0.05],
  ] as const;
  audioFields = [
    ['gain', 0, 2, 0.01],
    ['audioIn', 0, 10, 0.05],
    ['audioOut', 0, 10, 0.05],
  ] as const;
  gradeFields = Object.keys(neutral).map((k) => {
    const bounds: Record<string, number[]> = {
      exposure: [-2, 2, 0.01],
      contrast: [0.5, 2, 0.01],
      saturation: [0, 2, 0.01],
    };
    const [min, max, step] =
      bounds[k] ||
      (['vignette', 'sharpen', 'grain', 'fade'].includes(k) ? [0, 1, 0.01] : [-100, 100, 1]);
    return { k, min, max, step };
  });
  label = (k: string) =>
    k
      .replace(/([A-Z])/g, ' $1')
      .replace('low ', 'Shadows ')
      .replace('mid ', 'Midtones ')
      .replace('high ', 'Highlights ');
  current = computed(() => {
    const sel = this.s.selected();
    return (sel.kind === 'audio' ? this.s.state().audio : this.s.state().video)[sel.index];
  });
  adjustClip(k: keyof Clip, v: unknown) {
    const { kind, index } = this.s.selected();
    this.s.change(
      (d) => Object.assign((kind === 'audio' ? d.audio : d.video)[index], { [k]: v }),
      'clip' + k,
      k === 'speed' || k === 'dissolve',
    );
  }
  field(k: keyof State, v: unknown) {
    this.s.change((d) => Object.assign(d, { [k]: v }), k);
  }
  grade(k: string, v: number) {
    this.s.change((d) => (d.grade[k] = v), 'grade' + k);
  }
  look(k: string) {
    this.s.bypass.set(false);
    this.field('grade', { ...neutral, ...looks[k] });
  }
  track(i: number, n: number) {
    this.s.change((d) => (d.tracks[i].gain = n), 'track' + i);
  }
  async use(v: CaptionStyle) {
    const next = { ...v };
    await this.s.face(next);
    this.s.patch(next);
  }
  async store(id = '', name = '') {
    const title = prompt('Style name', name || 'My style');
    if (!title?.trim()) return;
    try {
      await this.s.request('/presets' + (id ? '/' + id : ''), id ? 'PUT' : 'POST', {
        name: title,
        config: this.style(),
      });
      await this.s.refresh();
    } catch (e) {
      this.s.fail(e);
    }
  }
  async erase(id: string) {
    if (confirm('Delete this style?'))
      try {
        await this.s.request('/presets/' + id, 'DELETE');
        await this.s.refresh();
      } catch (e) {
        this.s.fail(e);
      }
  }
  async sub(fmt: 'srt' | 'vtt') {
    await this.s.save();
    if (this.s.status() !== 'Saved') return;
    const a = document.createElement('a');
    a.href = this.service.getSubtitleUrl(this.s.project()!.id, fmt);
    a.click();
  }
  async render() {
    if (this.isRendering()) return;
    this.isRendering.set(true);
    this.job.set(null);
    try {
      const d = this.s.state(),
        g = d.grade;
      const captions = d.caps.map((c) => painted(c, d.style));
      const style = {
        ...d.style,
        layouts: captions.map((c) => measure(c, d.style, this.s.ratio())),
      };
      const sequence = {
        video: d.video,
        audio: d.audio,
        tracks: d.tracks,
        normalize: d.normalize,
        captions,
        fps: d.fps,
        quality: d.quality,
        cube: cube(g),
        vignette: g['vignette'],
        sharpen: g['sharpen'],
        grain: g['grain'],
      };
      await this.s.save();
      if (this.s.status() !== 'Saved') throw Error('Save the project before rendering');
      const job = await this.s.request('/render/' + this.s.project()!.id, 'POST', {
        sequence,
        style,
        resolution: d.resolution,
        aspect_ratio: d.aspect,
      });
      this.job.set(job);
      this.service.pollRender(job.id).subscribe({
        next: (j) => {
          this.job.set(j);
          if (!['queued', 'processing'].includes(j.status)) this.isRendering.set(false);
        },
        error: (e) => {
          this.isRendering.set(false);
          this.s.fail(e);
        },
      });
    } catch (e) {
      this.s.fail(e);
      this.isRendering.set(false);
    }
  }
  cancel() {
    const j = this.job();
    if (j) this.service.cancelRender(j.id).subscribe({ error: this.s.fail });
  }
  readonly fonts = inject(FontLibrary);
  readonly systemFonts = [
    'Impact, Arial Black, sans-serif',
    'Arial, sans-serif',
    'Arial Black, sans-serif',
    'Georgia, serif',
    'Verdana, sans-serif',
    'Times New Roman, serif',
  ];
  busy = signal(false);
  notice = signal('');
  readonly sliders = (
    [
      ['x', 'Horizontal', 0, 100, 0.1, true],
      ['y', 'Vertical', 0, 100, 0.1, true],
      ['textOpacity', 'Text opacity', 0, 100, 1, true],
      ['spacing', 'Letter spacing', -2, 12, 0.25, false],
      ['strokeWidth', 'Stroke width', 0, 10, 0.25, false],
      ['strokeOpacity', 'Stroke opacity', 0, 100, 1, true],
      ['shadow', 'Shadow offset', 0, 16, 0.5, false],
      ['shadowOpacity', 'Shadow opacity', 0, 100, 1, true],
      ['bgOpacity', 'Pill opacity', 0, 100, 1, true],
      ['padding', 'Padding', 0, 36, 1, false],
      ['radius', 'Corner radius', 0, 80, 1, false],
    ] as const
  ).map(([key, label, min, max, step, percent]) => ({ key, label, min, max, step, percent }));
  value(key: keyof CaptionStyle) {
    const factor = this.sliders.find((r) => r.key === key)?.percent ? 100 : 1;
    return Number((Number(this.style()[key]) * factor).toFixed(2));
  }
  adjust(key: keyof CaptionStyle, n: number) {
    const factor = this.sliders.find((r) => r.key === key)?.percent ? 100 : 1;
    this.patchStyle({ [key]: n / factor });
  }
  selectedPlacement() {
    const { x, y } = this.style();
    return x !== 0.5 ? '' : y === 0.5 ? 'center' : y === 0.15 ? 'top' : y === 0.82 ? 'bottom' : '';
  }
  place(pos: string) {
    const placement = pos === 'center' ? 'center' : pos === 'top' ? 'top' : 'bottom';
    this.patchStyle({
      placement,
      x: 0.5,
      y: placement === 'top' ? 0.15 : placement === 'center' ? 0.5 : 0.82,
    });
  }
  async choose(value: string) {
    this.notice.set('');
    this.busy.set(true);
    try {
      const fontId = this.systemFonts.includes(value) ? null : value;
      this.patchStyle({ fontId, fontFamily: fontId ? await this.fonts.use(fontId) : value });
    } catch (e) {
      this.notice.set(String(e));
    } finally {
      this.busy.set(false);
    }
  }
  async upload(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.busy.set(true);
    try {
      await this.choose(await this.fonts.upload(file));
    } catch (e) {
      this.notice.set(String(e));
    } finally {
      this.busy.set(false);
    }
  }
  async removeFont() {
    const id = this.style().fontId;
    if (!id || !confirm('Delete this local font for every project?')) return;
    this.busy.set(true);
    try {
      await this.fonts.remove(id);
      await this.choose(this.systemFonts[1]);
    } catch (e) {
      this.notice.set(String(e));
    } finally {
      this.busy.set(false);
    }
  }
  Math = Math;
  adjustColor(k: string, v: string) {
    this.s.patch({ [k]: v });
  }
  rates = computed(() =>
    Array.from(new Set([24, 25, 30, 48, 50, 60, this.s.state().fps])).sort((a, b) => a - b),
  );
}
