import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CaptionStyle, PRESET_DEFAULTS } from '../../core/models/style.model';
import { FontLibrary, GoogleFontItem } from './font-library';
import { Studio } from './studio';
import { looks, neutral, starters, painted, State, Clip } from './timeline-model';
import { measure } from './caption-layout';
import { cube } from './grade';
import { ExportService } from '../../core/services/export.service';
import { JobStatus } from '../../core/models/caption.model';

export interface AppleFontPreset {
  label: string;
  subtitle: string;
  cssStack: string;
  googleFamily: string;
  variant: string;
}

@Component({
  selector: 'nc-inspector',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './inspector.html',
})
export class Inspector {
  s = inject(Studio);
  service = inject(ExportService);
  readonly fonts = inject(FontLibrary);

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

  // Clear Liquid Glass Font Picker state
  fontPickerOpen = signal(false);
  fontTab = signal<'google' | 'apple' | 'local' | 'system'>('google');
  fontQuery = signal('');
  fontCategory = signal<'all' | 'sans-serif' | 'serif' | 'display' | 'monospace' | 'handwriting'>(
    'all',
  );
  fontVariant = signal<'regular' | '600' | '700' | 'italic'>('700');
  googleLimit = signal(24);
  installingKey = signal('');
  busy = signal(false);
  notice = signal('');

  readonly fontCategories = [
    { id: 'all', label: 'All' },
    { id: 'sans-serif', label: 'Sans' },
    { id: 'display', label: 'Display' },
    { id: 'serif', label: 'Serif' },
    { id: 'monospace', label: 'Mono' },
    { id: 'handwriting', label: 'Script' },
  ] as const;

  readonly fontWeights = [
    { id: 'regular', label: 'Regular' },
    { id: '600', label: 'Semi' },
    { id: '700', label: 'Bold' },
    { id: 'italic', label: 'Italic' },
  ] as const;

  readonly appleFonts: AppleFontPreset[] = [
    {
      label: 'SF Pro Display',
      subtitle: 'macOS Display · FFmpeg via Inter Bold',
      cssStack: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Inter', sans-serif",
      googleFamily: 'Inter',
      variant: '700',
    },
    {
      label: 'SF Pro Text',
      subtitle: 'macOS Clean Sans · FFmpeg via Inter',
      cssStack: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', sans-serif",
      googleFamily: 'Inter',
      variant: 'regular',
    },
    {
      label: 'SF Pro Rounded',
      subtitle: 'macOS Soft Rounded · FFmpeg via Nunito',
      cssStack: "ui-rounded, 'SF Pro Rounded', 'Nunito', sans-serif",
      googleFamily: 'Nunito',
      variant: '700',
    },
    {
      label: 'SF Mono',
      subtitle: 'macOS Code Mono · FFmpeg via JetBrains Mono',
      cssStack: "ui-monospace, 'SF Mono', 'JetBrains Mono', monospace",
      googleFamily: 'JetBrains Mono',
      variant: '600',
    },
    {
      label: 'New York',
      subtitle: 'macOS Editorial Serif · FFmpeg via Newsreader',
      cssStack: "ui-serif, 'New York', 'Newsreader', Georgia, serif",
      googleFamily: 'Newsreader',
      variant: '600',
    },
  ];

  readonly systemFonts = [
    'Impact, Arial Black, sans-serif',
    'Arial, sans-serif',
    'Arial Black, sans-serif',
    'Georgia, serif',
    'Verdana, sans-serif',
    'Times New Roman, serif',
  ];

  activeFontFace = computed(() => {
    const id = this.style().fontId;
    if (!id) return null;
    return this.fonts.faces().find((f) => f.id === id) || null;
  });

  activeFontLabel = computed(() => {
    const face = this.activeFontFace();
    if (face) return face.label || face.name;
    const raw = this.style().fontFamily || 'Arial';
    return raw.split(',')[0].replace(/['"]/g, '').trim();
  });

  activeFontBadge = computed(() => {
    const face = this.activeFontFace();
    if (face) {
      if (face.source === 'apple') return 'Apple';
      if (face.source === 'google') return 'Google';
      return 'Local';
    }
    const raw = (this.style().fontFamily || '').toLowerCase();
    if (raw.includes('sf pro') || raw.includes('sf mono') || raw.includes('new york')) {
      return 'Apple';
    }
    return 'System';
  });

  filteredGoogleAll = computed(() => {
    const q = this.fontQuery().trim().toLowerCase();
    const cat = this.fontCategory();
    return this.fonts.googleFonts().filter((item) => {
      if (cat !== 'all' && item.category !== cat) return false;
      if (q && !item.family.toLowerCase().includes(q)) return false;
      return true;
    });
  });

  visibleGoogleFonts = computed(() => this.filteredGoogleAll().slice(0, this.googleLimit()));

  constructor() {
    // Load live Google Font CSS previews whenever the visible rows change
    effect(() => {
      if (!this.fontPickerOpen()) return;
      const tab = this.fontTab();
      if (tab === 'google') {
        const list = this.visibleGoogleFonts().map((f) => f.family);
        if (list.length) this.fonts.preloadPreviews(list);
      } else if (tab === 'apple') {
        this.fonts.preloadPreviews(this.appleFonts.map((a) => a.googleFamily));
      }
    });
  }

  async toggleFontPicker() {
    const next = !this.fontPickerOpen();
    this.fontPickerOpen.set(next);
    if (next) {
      this.notice.set('');
      try {
        await Promise.all([this.fonts.refresh(), this.fonts.loadGoogleCatalog()]);
      } catch (e) {
        this.notice.set(e instanceof Error ? e.message : String(e));
      }
    }
  }

  setFontQuery(q: string) {
    this.fontQuery.set(q);
    this.googleLimit.set(24);
  }

  setFontCategory(cat: 'all' | 'sans-serif' | 'serif' | 'display' | 'monospace' | 'handwriting') {
    this.fontCategory.set(cat);
    this.googleLimit.set(24);
  }

  showMoreGoogle() {
    this.googleLimit.update((n) => n + 30);
  }

  async selectGoogleFont(item: GoogleFontItem | string) {
    const family = typeof item === 'string' ? item.trim() : item.family;
    if (!family) return;
    const requestedVariant = this.fontVariant();
    const available = typeof item === 'string' ? [] : item.variants;
    const variant =
      !available.length || available.includes(requestedVariant)
        ? requestedVariant
        : available.includes('700')
          ? '700'
          : available[0] || 'regular';

    this.notice.set('');
    this.busy.set(true);
    this.installingKey.set(family);
    try {
      const face = await this.fonts.installGoogle(family, variant, 'google', family);
      await this.choose(face.id);
    } catch (e) {
      this.notice.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.busy.set(false);
      this.installingKey.set('');
    }
  }

  async selectAppleFont(preset: AppleFontPreset) {
    this.notice.set('');
    this.busy.set(true);
    this.installingKey.set(preset.label);
    try {
      const face = await this.fonts.installGoogle(
        preset.googleFamily,
        preset.variant,
        'apple',
        preset.label,
      );
      await this.choose(face.id);
    } catch {
      // Offline fallback: apply native Apple stack directly
      await this.choose(preset.cssStack);
      this.notice.set(`Offline: using native ${preset.label} system stack.`);
    } finally {
      this.busy.set(false);
      this.installingKey.set('');
    }
  }

  async deleteLocalFont(id: string, ev: Event) {
    ev.stopPropagation();
    if (!confirm('Delete this local font for every project?')) return;
    this.busy.set(true);
    try {
      const wasActive = this.style().fontId === id;
      await this.fonts.remove(id);
      if (wasActive) {
        await this.choose(this.systemFonts[1]);
      }
    } catch (e) {
      this.notice.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.busy.set(false);
    }
  }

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
      const fontId = /^[a-f0-9]{64}$/.test(value) ? value : null;
      this.patchStyle({ fontId, fontFamily: fontId ? await this.fonts.use(fontId) : value });
    } catch (e) {
      this.notice.set(e instanceof Error ? e.message : String(e));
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
      this.notice.set(e instanceof Error ? e.message : String(e));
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
      this.notice.set(e instanceof Error ? e.message : String(e));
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