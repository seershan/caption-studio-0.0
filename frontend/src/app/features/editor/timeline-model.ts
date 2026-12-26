import { CaptionSegment as Cue } from '../../core/models/caption.model';
import { CaptionStyle, PRESET_DEFAULTS } from '../../core/models/style.model';

export const uid = () => crypto.randomUUID();
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(v, b));

export interface SilenceSpan {
  start: number;
  end: number;
  duration?: number;
}

export const clip = (end: number, asset = '', track = 1, at = 0) => ({
  id: uid(),
  name: '',
  start: 0,
  end,
  limit: end,
  asset: asset || null,
  track,
  at,
  speed: 1,
  zoom: 1,
  rotate: 0,
  flipH: false,
  flipV: false,
  opacity: 1,
  fadeIn: 0,
  fadeOut: 0,
  dissolve: 0,
  gain: 1,
  audioIn: 0,
  audioOut: 0,
  muted: false,
});

export type Clip = ReturnType<typeof clip>;
export const lengthOf = (c: Clip) => (c.end - c.start) / c.speed;
export type Grade = Record<string, number>;

export const neutral: Grade = {
  exposure: 0,
  contrast: 1,
  highlights: 0,
  shadows: 0,
  saturation: 1,
  vibrance: 0,
  temperature: 0,
  tint: 0,
  lowR: 0,
  lowG: 0,
  lowB: 0,
  midR: 0,
  midG: 0,
  midB: 0,
  highR: 0,
  highG: 0,
  highB: 0,
  vignette: 0,
  sharpen: 0,
  grain: 0,
  fade: 0,
};

export const looks: Record<string, Grade> = {
  Neutral: {},
  'Cinematic Teal & Orange': {
    lowB: 28,
    lowG: 15,
    lowR: -22,
    highR: 30,
    highB: -26,
    contrast: 1.15,
    vignette: 0.3,
  },
  'Warm Film 35mm': { temperature: 32, grain: 0.29, fade: 0.14, contrast: 1.08 },
  'Moody Contrast': { exposure: -0.35, contrast: 1.32, saturation: 0.7, lowB: 14, vignette: 0.48 },
  'Crisp Vlog': { exposure: 0.18, sharpen: 0.5, vibrance: 35 },
  'Noir B&W': { saturation: 0, contrast: 1.32, grain: 0.18, vignette: 0.4 },
};

export const defaults = {
  keywords: '',
  auto: false,
  emoji: false,
  mapping: 'love=♥,fire=🔥,star=★,win=🏆,money=💰,music=♫,idea=💡',
  emphasisScale: 1.12,
  emphasisColor: '#FFCB45',
};

const style = (p: keyof typeof PRESET_DEFAULTS, extra: Partial<CaptionStyle>): CaptionStyle => ({
  ...defaults,
  ...PRESET_DEFAULTS[p],
  ...extra,
});

export const starters: Record<string, CaptionStyle> = {
  'Hormozi Bold': style('bold_kinetic', {
    fontFamily: 'Arial Black, sans-serif',
    fontSize: 38,
    auto: true,
    strokeWidth: 4,
  }),
  'Cinematic Minimal': style('cinematic', {
    fontFamily: 'Arial, sans-serif',
    fontSize: 22,
    spacing: 1.25,
    strokeWidth: 0,
  }),
  'Apple Glass Pill': style('pop', {
    fontFamily: 'Arial, sans-serif',
    uppercase: false,
    showBackground: true,
    bgOpacity: 0.52,
    radius: 36,
    strokeWidth: 0,
    padding: 16,
    y: 0.8,
  }),
  'Neon Karaoke': style('karaoke', {
    highlightColor: '#48ffca',
    bgColor: '#130c29',
    strokeWidth: 1,
  }),
  'Documentary Serif': style('cinematic', { fontSize: 28, textColor: '#fff4ce', shadow: 3 }),
};

export const DEFAULT_TRACK_NAMES = ['V1', 'C1', 'A1', 'A2', 'A3'];

export interface State {
  video: Clip[];
  audio: Clip[];
  caps: Cue[];
  style: CaptionStyle;
  grade: Grade;
  markers: { at: number; name: string; color: string }[];
  tracks: { gain: number; solo: boolean; mute: boolean }[];
  trackNames?: string[];
  normalize: boolean;
  aspect: string;
  resolution: string;
  fps: number;
  quality: string;
  inPoint: number;
  outPoint: number;
}

export interface TimelineEntry {
  id: string;
  name: string;
  data: State;
}

export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  aspect_ratio: string;
  resolution: string;
  fps: number;
  quality: string;
  config: {
    style?: Partial<CaptionStyle>;
    grade?: Grade;
    tracks?: { gain: number; solo: boolean; mute: boolean }[];
    normalize?: boolean;
    aspect?: string;
    resolution?: string;
    fps?: number;
    quality?: string;
  };
  created_at?: string;
  updated_at?: string;
}

export function fresh(duration: number, fps: number, caps: Cue[]): State {
  return {
    video: [clip(duration)],
    audio: [],
    caps,
    style: style('bold_kinetic', {}),
    grade: { ...neutral },
    markers: [],
    tracks: [1, 2, 3].map(() => ({ gain: 1, mute: false, solo: false })),
    trackNames: [...DEFAULT_TRACK_NAMES],
    normalize: false,
    aspect: 'original',
    resolution: '1080p',
    fps: clamp(Math.round(fps || 30), 12, 120),
    quality: 'standard',
    inPoint: 0,
    outPoint: 0,
  };
}

export function cleanState(raw: Record<string, unknown>, fallback: State): State {
  const copy = structuredClone(raw) as Record<string, unknown>;
  delete copy['timelines'];
  delete copy['activeTimelineId'];
  const merged = { ...fallback, ...copy } as State;
  merged.style = { ...fallback.style, ...(merged.style || {}) };
  merged.grade = { ...neutral, ...(merged.grade || {}) };
  if (!Array.isArray(merged.trackNames) || merged.trackNames.length !== 5) {
    merged.trackNames = [...DEFAULT_TRACK_NAMES];
  }
  if (!Array.isArray(merged.video) || !merged.video.length) {
    merged.video = fallback.video;
  }
  return merged;
}

export function unpackTimelines(
  raw: Record<string, unknown> | null | undefined,
  fallback: State,
): { activeId: string; list: TimelineEntry[] } {
  if (!raw || typeof raw !== 'object') {
    const id = 'main';
    return { activeId: id, list: [{ id, name: 'Main Timeline', data: fallback }] };
  }

  const rawList = raw['timelines'];
  if (Array.isArray(rawList) && rawList.length > 0) {
    const list: TimelineEntry[] = rawList
      .filter((t): t is Record<string, unknown> => !!t && typeof t === 'object')
      .map((t, i) => ({
        id: typeof t['id'] === 'string' && t['id'] ? t['id'] : uid(),
        name: typeof t['name'] === 'string' && t['name'].trim() ? t['name'].trim() : `Timeline ${i + 1}`,
        data: cleanState(
          (t['data'] && typeof t['data'] === 'object' ? t['data'] : raw) as Record<string, unknown>,
          fallback,
        ),
      }));

    if (list.length) {
      const requested = typeof raw['activeTimelineId'] === 'string' ? raw['activeTimelineId'] : '';
      const activeId = list.some((t) => t.id === requested) ? requested : list[0].id;
      return { activeId, list };
    }
  }

  const id = 'main';
  return {
    activeId: id,
    list: [{ id, name: 'Main Timeline', data: cleanState(raw, fallback) }],
  };
}

export function arrange(video: Clip[]) {
  let t = 0;
  return video.map((c, i) => {
    const overlap = i ? Math.min(c.dissolve, lengthOf(c) / 2, lengthOf(video[i - 1]) / 2) : 0;
    const at = t - overlap;
    t = at + lengthOf(c);
    return { ...c, at, until: t, overlap };
  });
}

export function tc(t: number, fps: number) {
  const n = Math.max(0, Math.round(t * fps));
  return [n / (fps * 3600), (n / (fps * 60)) % 60, (n / fps) % 60, n % fps]
    .map((x) => String(Math.floor(x)).padStart(2, '0'))
    .join(':');
}

export function retext(c: Cue, text: string) {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  c.text = text;
  c.words = parts.map((text, i) => ({
    text,
    start: c.start + ((c.end - c.start) * i) / parts.length,
    end: c.start + ((c.end - c.start) * (i + 1)) / parts.length,
  }));
}

export function painted(c: Cue, s: CaptionStyle): Cue {
  const clean = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const keys = new Set((s.keywords || '').split(',').map(clean).filter(Boolean));
  const map = new Map(
    (s.mapping || '').split(',').map((pair) => {
      const [k, v] = pair.split('=');
      return [clean(k), v?.trim()];
    }),
  );
  const copy = structuredClone(c);
  if (!copy.words.length && (keys.size || s.auto)) retext(copy, c.text);
  copy.words = copy.words.map((w) => {
    const k = clean(w.text),
      emphasis = keys.has(k) || !!(s.auto && (k.length >= 7 || /\d/.test(k) || map.has(k)));
    return {
      ...w,
      emphasis,
      text: w.text.trim() + (emphasis && s.emoji && map.get(k) ? ' ' + map.get(k) : ''),
    };
  });
  return copy;
}

export function range(c: Cue, a: number, b: number): Cue {
  const f = (x: number) => a + ((x - c.start) * (b - a)) / Math.max(0.000001, c.end - c.start);
  return {
    ...c,
    start: a,
    end: b,
    words: c.words.map((w) => ({ ...w, start: f(w.start), end: f(w.end) })),
  };
}

// Remap caption fragments through source time when a video edit ripples the story.
export function conform(
  old: State,
  next: State,
  split?: [string, string] | Record<string, string>,
) {
  const before = arrange(old.video),
    caps: Cue[] = [];
  const lookupParent = (id: string) => {
    if (!split) return id;
    if (Array.isArray(split)) return id === split[1] ? split[0] : id;
    return split[id] || id;
  };

  for (const v of arrange(next.video)) {
    const src = before.find((b) => b.id === lookupParent(v.id));
    if (!src) continue;
    const lo = src.at + (v.start - src.start) / src.speed,
      hi = src.at + (v.end - src.start) / src.speed;
    const map = (x: number) => v.at + ((x - lo) * src.speed) / v.speed;
    for (const c of old.caps) {
      const j = before.indexOf(src);
      const a = Math.max(lo, src.at + src.overlap / 2, c.start),
        b = Math.min(hi, src.until - (before[j + 1]?.overlap || 0) / 2, c.end);
      if (b - a < 0.001) continue;
      const words = c.words
        .filter((w) => w.end > a && w.start < b)
        .map((w) => ({ ...w, start: map(Math.max(w.start, a)), end: map(Math.min(w.end, b)) }));
      if (!words.length && c.words.length) continue;
      caps.push({
        start: map(a),
        end: map(b),
        text: words.length ? words.map((w) => w.text.trim()).join(' ') : c.text,
        words,
      });
    }
  }
  caps.sort((a, b) => a.start - b.start);
  for (let i = 1; i < caps.length; i++) {
    const prev = caps[i - 1],
      cur = caps[i];
    if (prev.end > cur.start) {
      const cut = (prev.end + cur.start) / 2;
      if (cut > prev.start && cut < cur.end) {
        caps[i - 1] = range(prev, prev.start, cut);
        caps[i] = range(cur, cut, cur.end);
      }
    }
  }
  next.caps = caps;
}

/** Slice and ripple-remove silent source-time intervals across all V1 clips, conforming C1 captions. */
export function cutSilencesFromState(
  old: State,
  silences: SilenceSpan[],
): { next: State; removedSeconds: number; cuts: number } | null {
  if (!silences.length) return null;

  const sorted = [...silences]
    .filter((s) => s.end > s.start + 0.02)
    .sort((a, b) => a.start - b.start);
  if (!sorted.length) return null;

  const next = structuredClone(old);
  const newVideo: Clip[] = [];
  const parentMap: Record<string, string> = {};
  let removedSeconds = 0;
  let cuts = 0;

  for (const c of old.video) {
    let cursor = c.start;
    const kept: [number, number][] = [];

    for (const s of sorted) {
      if (s.end <= cursor) continue;
      if (s.start >= c.end) break;

      const silStart = Math.max(s.start, cursor);
      const silEnd = Math.min(s.end, c.end);

      if (silStart > cursor + 0.04) {
        kept.push([cursor, silStart]);
      }
      if (silEnd > silStart) {
        removedSeconds += (silEnd - silStart) / c.speed;
        cuts++;
      }
      cursor = silEnd;
    }

    if (c.end > cursor + 0.04) {
      kept.push([cursor, c.end]);
    }

    kept.forEach(([segStart, segEnd], idx) => {
      const id = idx === 0 && kept.length === 1 ? c.id : uid();
      parentMap[id] = c.id;
      newVideo.push({
        ...c,
        id,
        start: segStart,
        end: segEnd,
        dissolve: idx === 0 ? c.dissolve : 0,
        fadeIn: idx === 0 ? c.fadeIn : 0,
        audioIn: idx === 0 ? c.audioIn : 0,
        fadeOut: idx === kept.length - 1 ? c.fadeOut : 0,
        audioOut: idx === kept.length - 1 ? c.audioOut : 0,
      });
    });
  }

  if (!newVideo.length || cuts === 0) return null;

  next.video = newVideo;
  conform(old, next, parentMap);

  const totalDur = arrange(next.video).at(-1)?.until || 0;
  next.inPoint = clamp(next.inPoint, 0, totalDur);
  next.outPoint = clamp(next.outPoint, 0, totalDur);

  return { next, removedSeconds, cuts };
}