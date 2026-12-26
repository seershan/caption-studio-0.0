import { Injectable, signal, computed, inject } from '@angular/core';
import { ApiService } from '../../core/services/api.service';
import { Project } from '../../core/models/project.model';
import { CaptionSegment as Cue } from '../../core/models/caption.model';
import {
  DEFAULT_TRACK_NAMES,
  ProjectTemplate,
  SilenceSpan,
  State,
  TimelineEntry,
  arrange,
  clamp,
  clip,
  conform,
  cutSilencesFromState,
  fresh,
  lengthOf,
  neutral,
  painted,
  range,
  tc,
  uid,
  unpackTimelines,
} from './timeline-model';
import { CaptionStyle } from '../../core/models/style.model';
import { FontLibrary } from './font-library';

export interface Asset {
  id: string;
  name: string;
  duration: number;
}

@Injectable()
export class Studio {
  api = inject(ApiService);
  fonts = inject(FontLibrary);

  project = signal<Project | null>(null);
  state = signal(fresh(1, 30, []));
  timelines = signal<TimelineEntry[]>([]);
  activeTimelineId = signal('');
  templates = signal<ProjectTemplate[]>([]);
  templatesModal = signal(false);

  time = signal(0);
  playing = signal(false);
  rate = signal(1);
  selected = signal({ kind: 'video', index: 0 });
  tool = signal('A');
  snap = signal(true);
  tab = signal('Caption');
  browser = signal('Transcript');
  left = signal(typeof window === 'undefined' ? true : window.innerWidth > 820);
  right = signal(typeof window === 'undefined' ? true : window.innerWidth > 820);
  help = signal(false);
  guides = signal(true);
  bypass = signal(false);
  scope = signal(false);
  zoom = signal(1);
  status = signal('Opening');
  error = signal('');
  ready = signal(false);
  assets = signal<Asset[]>([]);
  presets = signal<{ id: string; name: string; config: CaptionStyle }[]>([]);

  // M4: AI Auto Silence Remover state
  silences = signal<SilenceSpan[]>([]);
  detectingSilences = signal(false);
  silenceMessage = signal('');

  story = computed(() => arrange(this.state().video));
  duration = computed(() => this.story().at(-1)!.until);
  frame = computed(() => 1 / this.state().fps);
  active = computed(() =>
    this.state().caps.findIndex((c) => c.start <= this.time() && c.end > this.time()),
  );
  caption = computed(() => {
    const c = this.state().caps[this.active()];
    return c ? painted(c, this.state().style) : null;
  });
  ratio = computed(() => {
    const a = this.state().aspect;
    return a === 'original'
      ? (this.project()?.width || 16) / (this.project()?.height || 9)
      : a === '9:16'
        ? 9 / 16
        : a === '16:9'
          ? 16 / 9
          : 1;
  });
  stamp = (t: number) => tc(t, this.state().fps);

  private undoStacks = new Map<string, State[]>();
  private redoStacks = new Map<string, State[]>();
  private sourceCaps: Cue[] = [];
  private last = '';
  private lastAt = 0;
  private revision = 0;
  private timer = 0;
  private serial = Promise.resolve();
  private key = '';

  private get undoList(): State[] {
    const id = this.activeTimelineId() || 'main';
    let stack = this.undoStacks.get(id);
    if (!stack) {
      stack = [];
      this.undoStacks.set(id, stack);
    }
    return stack;
  }

  private get redoList(): State[] {
    const id = this.activeTimelineId() || 'main';
    let stack = this.redoStacks.get(id);
    if (!stack) {
      stack = [];
      this.redoStacks.set(id, stack);
    }
    return stack;
  }

  private isCompactViewport(): boolean {
    return typeof window !== 'undefined' && window.innerWidth <= 820;
  }

  toggleLeft() {
    const next = !this.left();
    this.left.set(next);
    if (next && this.isCompactViewport()) {
      this.right.set(false);
    }
  }

  toggleRight() {
    const next = !this.right();
    this.right.set(next);
    if (next && this.isCompactViewport()) {
      this.left.set(false);
    }
  }

  closeDrawersIfCompact() {
    if (this.isCompactViewport()) {
      this.left.set(false);
      this.right.set(false);
    }
  }

  trackName(index: number): string {
    const names = this.state().trackNames;
    return names?.[index]?.trim() || DEFAULT_TRACK_NAMES[index] || `T${index + 1}`;
  }

  async request(path: string, method = 'GET', body?: unknown) {
    const form = body instanceof FormData;
    const res = await fetch(this.api.baseUrl + path, {
      method,
      headers: form ? {} : { 'Content-Type': 'application/json' },
      body: form ? body : body === undefined ? undefined : JSON.stringify(body),
      keepalive: method === 'PUT' && JSON.stringify(body)?.length < 30000,
    });
    if (!res.ok) {
      let msg: unknown = 'Request failed';
      try {
        msg = (await res.json()).detail;
      } catch {}
      throw Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    }
    return res.json();
  }

  fail = (e: unknown) => {
    this.error.set(String(e));
  };

  async open(key: string, applyTemplateId?: string | null) {
    this.key = key;
    try {
      const [p, caps, saved] = await Promise.all([
        this.request('/video/' + key),
        this.request('/captions/' + key),
        this.request('/projects/' + key + '/state'),
        this.refresh(),
        this.fonts.refresh(),
      ]);
      this.revision = saved.revision;
      this.sourceCaps = Array.isArray(caps) ? caps : [];

      const fallback = fresh(p.duration || 1, p.fps, structuredClone(this.sourceCaps));
      if (!saved.data) {
        try {
          const k = 'newcaps:phase8:' + key;
          Object.assign(fallback.style, JSON.parse(localStorage.getItem(k) || '{}'));
          fallback.aspect = localStorage.getItem(k + ':aspect') || 'original';
        } catch {}
      }

      const unpacked = unpackTimelines(saved.data, fallback);
      this.timelines.set(unpacked.list);
      this.activeTimelineId.set(unpacked.activeId);

      const activeEntry = unpacked.list.find((t) => t.id === unpacked.activeId) || unpacked.list[0];
      await this.face(activeEntry.data.style);

      this.state.set(activeEntry.data);
      this.project.set(p);
      this.ready.set(true);
      this.status.set('Saved');

      if (applyTemplateId) {
        const tpl = this.templates().find((t) => t.id === applyTemplateId);
        if (tpl) {
          await this.applyTemplate(tpl);
        }
      }
    } catch (e) {
      this.fail(e);
    }
  }

  async face(style: CaptionStyle) {
    if (style.fontId)
      try {
        style.fontFamily = await this.fonts.use(style.fontId);
      } catch {
        style.fontId = null;
        style.fontFamily = 'Arial, sans-serif';
        this.error.set('Font unavailable. Using Arial.');
      }
  }

  async refresh() {
    const [audio, presets, templates] = await Promise.all([
      this.request('/audio'),
      this.request('/presets'),
      this.request('/templates').catch(() => []),
    ]);
    this.assets.set(audio);
    this.presets.set(presets);
    this.templates.set(templates);
  }

  private syncActiveIntoTimelines(currentState: State): TimelineEntry[] {
    const id = this.activeTimelineId();
    const list = this.timelines();
    if (!list.length) {
      const next = [{ id: id || 'main', name: 'Main Timeline', data: currentState }];
      this.timelines.set(next);
      this.activeTimelineId.set(next[0].id);
      return next;
    }
    const updated = list.map((t) => (t.id === id ? { ...t, data: currentState } : t));
    this.timelines.set(updated);
    return updated;
  }

  save() {
    clearTimeout(this.timer);
    if (!this.ready()) return this.serial;
    const currentState = this.state();
    const allTimelines = this.syncActiveIntoTimelines(currentState);
    const payload = {
      ...currentState,
      activeTimelineId: this.activeTimelineId(),
      timelines: allTimelines,
    };
    this.status.set('Saving');
    this.serial = this.serial
      .then(async () => {
        const r = await this.request('/projects/' + this.key + '/state', 'PUT', {
          data: payload,
          revision: this.revision,
        });
        this.revision = r.revision;
        if (this.state() === currentState) this.status.set('Saved');
      })
      .catch((e) => {
        this.status.set('Unsaved');
        this.fail(e);
      });
    return this.serial;
  }

  dirty() {
    this.status.set('Unsaved');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.save(), 500);
  }

  record(old: State, group = '') {
    if (!group || group !== this.last || performance.now() - this.lastAt > 550) {
      this.undoList.push(old);
      if (this.undoList.length > 65) this.undoList.shift();
    }
    this.last = group;
    this.lastAt = performance.now();
    this.redoStacks.set(this.activeTimelineId() || 'main', []);
    this.dirty();
  }

  change(fn: (s: State) => void, group = '', rip = false) {
    const old = this.state();
    const light =
      group.startsWith('grade') ||
      group.startsWith('style') ||
      group === 'resolution' ||
      group === 'quality';
    const s = light
      ? { ...old, style: { ...old.style }, grade: { ...old.grade } }
      : structuredClone(old);
    fn(s);
    if (rip) conform(old, s);
    this.state.set(s);
    this.record(old, group);
    this.seek(this.time());
  }

  history(redo = false) {
    const from = redo ? this.redoList : this.undoList,
      to = redo ? this.undoList : this.redoList;
    const s = from.pop();
    if (!s) return;
    to.push(this.state());
    this.state.set(s);
    const sel = this.selected(),
      list = sel.kind === 'caps' ? s.caps : sel.kind === 'audio' ? s.audio : s.video;
    if (!list[sel.index]) this.selected.set({ kind: 'video', index: 0 });
    this.last = '';
    this.dirty();
    this.seek(this.time());
  }

  seek(t: number) {
    this.time.set(clamp(t, 0, this.duration()));
  }

  select(kind: string, index: number) {
    this.selected.set({ kind, index });
    if (!this.isCompactViewport()) {
      this.right.set(true);
    }
    this.tab.set(
      kind === 'video' ? 'Video' : kind === 'audio' || kind === 'original' ? 'Audio' : 'Caption',
    );
  }

  edit(i: number) {
    this.left.set(true);
    if (this.isCompactViewport()) this.right.set(false);
    this.browser.set('Transcript');
    this.select('caps', i);
    setTimeout(() => document.getElementById('cue' + i)?.focus(), 30);
  }

  patch(p: Partial<CaptionStyle>) {
    this.change((s) => Object.assign(s.style, p), 'style' + Object.keys(p)[0]);
  }

  add(a: Asset, track = 2, at = this.time()) {
    this.change((s) => s.audio.push(clip(a.duration, a.id, track, at)));
    this.select('audio', this.state().audio.length - 1);
  }

  split(t = this.time(), sel = this.selected()) {
    const kind = sel.kind === 'original' ? 'video' : sel.kind;
    const old = this.state(),
      s = structuredClone(old);
    if (kind === 'caps') {
      const i = sel.index,
        c = s.caps[i];
      if (!c || c.words.length < 2) return;
      if (t <= c.start || t >= c.end) t = (c.start + c.end) / 2;
      const n = clamp(c.words.filter((w) => w.start < t).length, 1, c.words.length - 1);
      const parts = [c.words.slice(0, n), c.words.slice(n)].map((ws, j) =>
        range(
          {
            text: ws.map((w) => w.text).join(' '),
            words: ws,
            start: ws[0].start,
            end: ws.at(-1)!.end,
          },
          j ? t : c.start,
          j ? c.end : t,
        ),
      );
      s.caps.splice(i, 1, ...parts);
    } else {
      const v = kind === 'video',
        items = v ? s.video : s.audio;
      const i = v
          ? this.story().reduce((prev, c, j) => (c.at <= t && c.until > t ? j : prev), -1)
          : sel.index,
        c = items[i];
      if (!c) return;
      const at = v ? this.story()[i].at : c.at;
      if (t - at < 0.01 || at + lengthOf(c) - t < 0.01) return;
      const cut = c.start + (t - at) * c.speed;
      const tail = { ...c, id: uid(), start: cut, at: t, dissolve: 0, fadeIn: 0, audioIn: 0 };
      c.end = cut;
      c.fadeOut = c.audioOut = 0;
      items.splice(i + 1, 0, tail);
      if (v) conform(old, s, [c.id, tail.id]);
      this.selected.set({ kind, index: i + 1 });
    }
    this.state.set(s);
    this.record(old);
  }

  remove() {
    const { kind, index } = this.selected(),
      v = kind === 'video' || kind === 'original';
    if (v && this.state().video.length === 1) {
      this.error.set('Keep at least one video clip.');
      return;
    }
    this.change(
      (s) => {
        if (v) s.video.splice(index, 1);
        else if (kind === 'audio') s.audio.splice(index, 1);
        else s.caps.splice(index, 1);
      },
      '',
      v,
    );
    this.selected.set({ kind: 'video', index: 0 });
  }

  marker() {
    const name = prompt('Marker name', 'Beat ' + (this.state().markers.length + 1));
    if (name) this.change((s) => s.markers.push({ name, at: this.time(), color: '#f59e0b' }));
  }

  // =========================================================================
  // M6: Multi-Timeline Management
  // =========================================================================
  async switchTimeline(id: string) {
    if (id === this.activeTimelineId()) return;
    const synced = this.syncActiveIntoTimelines(this.state());
    const target = synced.find((t) => t.id === id);
    if (!target) return;

    this.playing.set(false);
    this.clearSilences();
    await this.face(target.data.style);
    this.activeTimelineId.set(id);
    this.state.set(target.data);
    this.selected.set({ kind: 'video', index: 0 });
    this.seek(0);
    this.dirty();
  }

  async addTimeline() {
    const p = this.project();
    if (!p) return;
    const defaultName = `Timeline ${this.timelines().length + 1}`;
    const name = prompt('New timeline name', defaultName);
    if (!name?.trim()) return;

    this.syncActiveIntoTimelines(this.state());
    const cur = this.state();
    const nextState = fresh(p.duration || 1, p.fps || cur.fps, structuredClone(this.sourceCaps));
    // Inherit active style & aspect ratio as a convenient starting point
    nextState.style = structuredClone(cur.style);
    nextState.aspect = cur.aspect;
    nextState.resolution = cur.resolution;

    const entry: TimelineEntry = { id: uid(), name: name.trim(), data: nextState };
    this.timelines.update((list) => [...list, entry]);
    this.playing.set(false);
    this.clearSilences();
    this.activeTimelineId.set(entry.id);
    this.state.set(nextState);
    this.selected.set({ kind: 'video', index: 0 });
    this.seek(0);
    this.dirty();
  }

  async duplicateTimeline(id = this.activeTimelineId()) {
    const synced = this.syncActiveIntoTimelines(this.state());
    const src = synced.find((t) => t.id === id);
    if (!src) return;

    const cloneData = structuredClone(src.data);
    const entry: TimelineEntry = {
      id: uid(),
      name: `${src.name} Copy`,
      data: cloneData,
    };
    this.timelines.update((list) => [...list, entry]);
    this.playing.set(false);
    this.clearSilences();
    await this.face(cloneData.style);
    this.activeTimelineId.set(entry.id);
    this.state.set(cloneData);
    this.selected.set({ kind: 'video', index: 0 });
    this.seek(0);
    this.dirty();
  }

  renameTimeline(id: string) {
    const found = this.timelines().find((t) => t.id === id);
    if (!found) return;
    const next = prompt('Rename timeline', found.name);
    if (!next?.trim() || next.trim() === found.name) return;
    this.timelines.update((list) =>
      list.map((t) => (t.id === id ? { ...t, name: next.trim() } : t)),
    );
    this.dirty();
  }

  async deleteTimeline(id: string) {
    const list = this.timelines();
    if (list.length <= 1) {
      this.error.set('Keep at least one timeline in the project.');
      return;
    }
    const found = list.find((t) => t.id === id);
    if (!found || !confirm(`Delete timeline "${found.name}"?`)) return;

    const remaining = list.filter((t) => t.id !== id);
    this.undoStacks.delete(id);
    this.redoStacks.delete(id);
    this.timelines.set(remaining);

    if (this.activeTimelineId() === id) {
      const next = remaining[0];
      await this.face(next.data.style);
      this.activeTimelineId.set(next.id);
      this.state.set(next.data);
      this.selected.set({ kind: 'video', index: 0 });
      this.seek(0);
    }
    this.dirty();
  }

  // =========================================================================
  // M6: Full Inline Renaming (Project, Tracks, Selected Clip)
  // =========================================================================
  async renameProject(newName: string) {
    const p = this.project();
    const clean = newName.trim();
    if (!p || !clean || clean === p.name) return;
    try {
      const updated = (await this.request('/projects/' + p.id, 'PATCH', {
        name: clean,
      })) as Project;
      this.project.set(updated);
    } catch (e) {
      this.fail(e);
    }
  }

  renameTrack(index: number) {
    const current = this.trackName(index);
    const next = prompt('Rename track label (leave blank to reset)', current);
    if (next === null) return;
    this.change((d) => {
      const arr = Array.isArray(d.trackNames) && d.trackNames.length === 5
        ? [...d.trackNames]
        : [...DEFAULT_TRACK_NAMES];
      arr[index] = next.trim() || DEFAULT_TRACK_NAMES[index];
      d.trackNames = arr;
    });
  }

  renameSelectedClip() {
    const { kind, index } = this.selected();
    if (kind === 'caps') {
      this.edit(index);
      return;
    }
    const isVideo = kind === 'video' || kind === 'original';
    const list = isVideo ? this.state().video : this.state().audio;
    const item = list[index];
    if (!item) return;

    const current = item.name || (isVideo ? `${this.project()?.name || 'Clip'} ${index + 1}` : '');
    const next = prompt('Rename selected clip (leave blank for default)', current);
    if (next === null) return;
    this.change((d) => {
      const target = (isVideo ? d.video : d.audio)[index];
      if (target) target.name = next.trim();
    });
  }

  // =========================================================================
  // M6: Reusable Studio Templates
  // =========================================================================
  async saveAsTemplate(name: string, description = '') {
    const clean = name.trim();
    if (!clean) return;
    const d = this.state();
    await this.request('/templates', 'POST', {
      name: clean,
      description: description.trim(),
      config: {
        style: d.style,
        grade: d.grade,
        tracks: d.tracks,
        normalize: d.normalize,
        aspect: d.aspect,
        resolution: d.resolution,
        fps: d.fps,
        quality: d.quality,
      },
    });
    await this.refresh();
  }

  async applyTemplate(tpl: ProjectTemplate) {
    const cfg = tpl.config || {};
    const nextStyle = { ...this.state().style, ...(cfg.style || {}) } as CaptionStyle;
    await this.face(nextStyle);
    this.bypass.set(false);
    this.change((d) => {
      d.style = nextStyle;
      if (cfg.grade) d.grade = { ...neutral, ...cfg.grade };
      if (Array.isArray(cfg.tracks) && cfg.tracks.length === 3) {
        d.tracks = structuredClone(cfg.tracks);
      }
      if (typeof cfg.normalize === 'boolean') d.normalize = cfg.normalize;
      if (cfg.aspect) d.aspect = cfg.aspect;
      if (cfg.resolution) d.resolution = cfg.resolution;
      if (cfg.fps) d.fps = cfg.fps;
      if (cfg.quality) d.quality = cfg.quality;
    });
  }

  async renameTemplate(id: string, name: string, description?: string) {
    const clean = name.trim();
    if (!clean) return;
    await this.request('/templates/' + id, 'PATCH', {
      name: clean,
      ...(description !== undefined ? { description: description.trim() } : {}),
    });
    await this.refresh();
  }

  async deleteTemplate(id: string) {
    await this.request('/templates/' + id, 'DELETE');
    await this.refresh();
  }

  // =========================================================================
  // M4: AI Auto Silence Remover
  // =========================================================================
  async detectSilences(noiseDb: number, minDuration: number, padding: number) {
    const p = this.project();
    if (!p || this.detectingSilences()) return;
    this.detectingSilences.set(true);
    this.silenceMessage.set('');
    try {
      const res = (await this.request('/projects/' + p.id + '/detect-silences', 'POST', {
        noise_db: noiseDb,
        min_duration: minDuration,
        padding,
      })) as { has_audio: boolean; silences: SilenceSpan[]; count: number; total_duration: number };
      if (!res.has_audio) {
        this.silences.set([]);
        this.silenceMessage.set('This video has no audio track to analyze.');
        return;
      }
      this.silences.set(res.silences);
      if (!res.silences.length) {
        this.silenceMessage.set(
          `No pauses found at ${noiseDb} dB / ${minDuration}s. Try raising the threshold (e.g. -28 dB).`,
        );
      } else {
        this.silenceMessage.set(
          `Previewing ${res.count} pause${res.count === 1 ? '' : 's'} on V1 — click Apply Cuts to ripple-remove.`,
        );
      }
    } catch (e) {
      this.fail(e);
    } finally {
      this.detectingSilences.set(false);
    }
  }

  applySilenceCuts(): boolean {
    const spans = this.silences();
    if (!spans.length) return false;
    const old = this.state();
    const res = cutSilencesFromState(old, spans);
    if (!res) {
      this.silenceMessage.set(
        'Cannot cut: either pauses are already removed or all audio falls below threshold.',
      );
      return false;
    }
    this.playing.set(false);
    this.state.set(res.next);
    this.selected.set({ kind: 'video', index: 0 });
    this.record(old);
    this.seek(this.time());
    this.silences.set([]);
    this.silenceMessage.set(
      `Removed ${res.cuts} pause${res.cuts === 1 ? '' : 's'} (−${res.removedSeconds.toFixed(1)}s). Press Ctrl+Z to undo.`,
    );
    return true;
  }

  clearSilences() {
    this.silences.set([]);
    this.silenceMessage.set('');
  }
}