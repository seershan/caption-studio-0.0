import { Injectable, signal } from '@angular/core';
import { Studio } from './studio';
import { Viewer } from './viewer';

export type ShortcutCategory = 'Playback' | 'Tools & Timeline' | 'Workspace';
export type ShortcutProfileId = 'fcp' | 'davinci' | 'premiere' | 'custom';

export type ShortcutActionId =
  | 'playPause'
  | 'auditionRange'
  | 'shuttleBack'
  | 'shuttleStop'
  | 'shuttleForward'
  | 'framePrev'
  | 'frameNext'
  | 'jumpBack'
  | 'jumpForward'
  | 'toolSelect'
  | 'toolBlade'
  | 'toolTrim'
  | 'toggleSnap'
  | 'splitClip'
  | 'deleteClip'
  | 'addMarker'
  | 'setIn'
  | 'setOut'
  | 'zoomIn'
  | 'zoomOut'
  | 'undo'
  | 'redo'
  | 'save'
  | 'toggleBypass'
  | 'toggleBrowser'
  | 'toggleInspector'
  | 'openShortcuts';

export interface ShortcutDef {
  id: ShortcutActionId;
  label: string;
  category: ShortcutCategory;
  defaultKeys: string[];
}

export type KeyMap = Record<ShortcutActionId, string[]>;

export const SHORTCUT_DEFS: ShortcutDef[] = [
  // Playback
  { id: 'playPause', label: 'Play / Pause', category: 'Playback', defaultKeys: ['Space'] },
  {
    id: 'auditionRange',
    label: 'Preview In/Out range',
    category: 'Playback',
    defaultKeys: ['Shift+Space'],
  },
  { id: 'shuttleBack', label: 'Shuttle reverse', category: 'Playback', defaultKeys: ['J'] },
  { id: 'shuttleStop', label: 'Shuttle pause', category: 'Playback', defaultKeys: ['K'] },
  { id: 'shuttleForward', label: 'Shuttle forward', category: 'Playback', defaultKeys: ['L'] },
  { id: 'framePrev', label: 'Step back 1 frame', category: 'Playback', defaultKeys: ['ArrowLeft'] },
  {
    id: 'frameNext',
    label: 'Step forward 1 frame',
    category: 'Playback',
    defaultKeys: ['ArrowRight'],
  },
  {
    id: 'jumpBack',
    label: 'Jump back 1 second',
    category: 'Playback',
    defaultKeys: ['Shift+ArrowLeft'],
  },
  {
    id: 'jumpForward',
    label: 'Jump forward 1 second',
    category: 'Playback',
    defaultKeys: ['Shift+ArrowRight'],
  },

  // Tools & Timeline
  { id: 'toolSelect', label: 'Select tool', category: 'Tools & Timeline', defaultKeys: ['A'] },
  { id: 'toolBlade', label: 'Blade / Cut tool', category: 'Tools & Timeline', defaultKeys: ['B'] },
  { id: 'toolTrim', label: 'Trim tool', category: 'Tools & Timeline', defaultKeys: ['T'] },
  {
    id: 'toggleSnap',
    label: 'Toggle magnetic snapping',
    category: 'Tools & Timeline',
    defaultKeys: ['N'],
  },
  {
    id: 'splitClip',
    label: 'Split selected track',
    category: 'Tools & Timeline',
    defaultKeys: ['S', 'Ctrl+B'],
  },
  {
    id: 'deleteClip',
    label: 'Delete / Ripple delete',
    category: 'Tools & Timeline',
    defaultKeys: ['Delete', 'Backspace'],
  },
  { id: 'addMarker', label: 'Add timeline marker', category: 'Tools & Timeline', defaultKeys: ['M'] },
  { id: 'setIn', label: 'Set range In point', category: 'Tools & Timeline', defaultKeys: ['I'] },
  { id: 'setOut', label: 'Set range Out point', category: 'Tools & Timeline', defaultKeys: ['O'] },
  {
    id: 'zoomIn',
    label: 'Zoom timeline in',
    category: 'Tools & Timeline',
    defaultKeys: ['=', '+'],
  },
  { id: 'zoomOut', label: 'Zoom timeline out', category: 'Tools & Timeline', defaultKeys: ['-'] },

  // Workspace
  { id: 'undo', label: 'Undo', category: 'Workspace', defaultKeys: ['Ctrl+Z'] },
  {
    id: 'redo',
    label: 'Redo',
    category: 'Workspace',
    defaultKeys: ['Ctrl+Y', 'Ctrl+Shift+Z'],
  },
  { id: 'save', label: 'Save project', category: 'Workspace', defaultKeys: ['Ctrl+S'] },
  {
    id: 'toggleBypass',
    label: 'Bypass / Compare color grade',
    category: 'Workspace',
    defaultKeys: ['Shift+D'],
  },
  {
    id: 'toggleBrowser',
    label: 'Toggle Browser panel',
    category: 'Workspace',
    defaultKeys: ['Ctrl+1'],
  },
  {
    id: 'toggleInspector',
    label: 'Toggle Inspector panel',
    category: 'Workspace',
    defaultKeys: ['Ctrl+2'],
  },
  {
    id: 'openShortcuts',
    label: 'Keyboard shortcuts',
    category: 'Workspace',
    defaultKeys: ['?'],
  },
];

const FCP_MAP: KeyMap = Object.fromEntries(
  SHORTCUT_DEFS.map((d) => [d.id, [...d.defaultKeys]]),
) as KeyMap;

const DAVINCI_MAP: KeyMap = {
  ...FCP_MAP,
  toolSelect: ['A'],
  toolBlade: ['B'],
  toolTrim: ['T'],
  splitClip: ['Ctrl+B', 'Ctrl+\\'],
  toggleBypass: ['Shift+D'],
  zoomIn: ['Ctrl+=', '='],
  zoomOut: ['Ctrl+-', '-'],
};

const PREMIERE_MAP: KeyMap = {
  ...FCP_MAP,
  toolSelect: ['V'],
  toolBlade: ['C'],
  toolTrim: ['B'],
  toggleSnap: ['S'],
  splitClip: ['Ctrl+K'],
  zoomIn: ['=', '+'],
  zoomOut: ['-'],
};

export const SHORTCUT_PROFILES: {
  id: Exclude<ShortcutProfileId, 'custom'>;
  name: string;
  map: KeyMap;
}[] = [
  { id: 'fcp', name: 'NewCaps / FCP', map: FCP_MAP },
  { id: 'davinci', name: 'DaVinci Resolve', map: DAVINCI_MAP },
  { id: 'premiere', name: 'Premiere Pro', map: PREMIERE_MAP },
];

const STORAGE_KEY = 'nc_shortcuts_v1';
const MODIFIER_ONLY = new Set(['Control', 'Shift', 'Alt', 'Meta']);
const SHIFT_SYMBOLS = new Set(['?', '+', '!', '@', '#', '$', '%', '^', '&', '*', '(', ')', '_', ':', '"', '<', '>', '{', '}', '|', '~']);

export function eventToCombo(e: KeyboardEvent): string | null {
  if (MODIFIER_ONLY.has(e.key)) return null;

  const ctrl = e.ctrlKey || e.metaKey;
  const alt = e.altKey;
  const shift = e.shiftKey;

  let key = e.key;
  if (key === ' ') key = 'Space';
  else if (key === 'Esc') key = 'Escape';
  else if (key.length === 1) key = key.toUpperCase();

  const parts: string[] = [];
  if (ctrl) parts.push('Ctrl');
  if (alt) parts.push('Alt');
  if (shift && !SHIFT_SYMBOLS.has(e.key)) parts.push('Shift');
  parts.push(key);

  return parts.join('+');
}

export function formatCombo(combo: string): string {
  return combo
    .replace(/\bArrowLeft\b/g, '←')
    .replace(/\bArrowRight\b/g, '→')
    .replace(/\bArrowUp\b/g, '↑')
    .replace(/\bArrowDown\b/g, '↓')
    .replace(/\bBackspace\b/g, '⌫')
    .replace(/\bDelete\b/g, 'Del');
}

@Injectable({ providedIn: 'root' })
export class ShortcutService {
  readonly defs = SHORTCUT_DEFS;
  readonly profiles = SHORTCUT_PROFILES;

  profile = signal<ShortcutProfileId>('fcp');
  bindings = signal<KeyMap>(this.cloneMap(FCP_MAP));

  constructor() {
    this.load();
  }

  private cloneMap(map: KeyMap): KeyMap {
    const out = {} as KeyMap;
    for (const def of SHORTCUT_DEFS) {
      out[def.id] = [...(map[def.id] ?? def.defaultKeys)];
    }
    return out;
  }

  private load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { profile?: ShortcutProfileId; bindings?: Partial<KeyMap> };
      const merged = this.cloneMap(FCP_MAP);
      if (parsed.bindings && typeof parsed.bindings === 'object') {
        for (const def of SHORTCUT_DEFS) {
          const val = parsed.bindings[def.id];
          if (Array.isArray(val)) {
            merged[def.id] = val.filter((x): x is string => typeof x === 'string' && x.length > 0);
          }
        }
      }
      this.bindings.set(merged);
      if (
        parsed.profile === 'fcp' ||
        parsed.profile === 'davinci' ||
        parsed.profile === 'premiere' ||
        parsed.profile === 'custom'
      ) {
        this.profile.set(parsed.profile);
      }
    } catch {
      // Fall back to defaults
    }
  }

  private persist() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ profile: this.profile(), bindings: this.bindings() }),
      );
    } catch {
      // Ignore storage restrictions
    }
  }

  keysFor(id: ShortcutActionId): string[] {
    return this.bindings()[id] || [];
  }

  primaryLabel(id: ShortcutActionId): string {
    const list = this.keysFor(id);
    return list.length ? formatCombo(list[0]) : 'Unbound';
  }

  applyProfile(id: Exclude<ShortcutProfileId, 'custom'>) {
    const found = SHORTCUT_PROFILES.find((p) => p.id === id);
    if (!found) return;
    this.bindings.set(this.cloneMap(found.map));
    this.profile.set(id);
    this.persist();
  }

  findConflict(combo: string, ignoreAction: ShortcutActionId): ShortcutDef | null {
    const map = this.bindings();
    for (const def of SHORTCUT_DEFS) {
      if (def.id === ignoreAction) continue;
      if ((map[def.id] || []).includes(combo)) {
        return def;
      }
    }
    return null;
  }

  setBinding(id: ShortcutActionId, combo: string, stealConflict = false) {
    const next = this.cloneMap(this.bindings());
    if (stealConflict) {
      for (const def of SHORTCUT_DEFS) {
        if (def.id !== id) {
          next[def.id] = next[def.id].filter((k) => k !== combo);
        }
      }
    }
    next[id] = [combo];
    this.bindings.set(next);
    this.profile.set('custom');
    this.persist();
  }

  clearBinding(id: ShortcutActionId) {
    const next = this.cloneMap(this.bindings());
    next[id] = [];
    this.bindings.set(next);
    this.profile.set('custom');
    this.persist();
  }

  resetOne(id: ShortcutActionId) {
    const def = SHORTCUT_DEFS.find((d) => d.id === id);
    if (!def) return;
    const next = this.cloneMap(this.bindings());
    next[id] = [...def.defaultKeys];
    this.bindings.set(next);
    this.profile.set('custom');
    this.persist();
  }

  resetAll() {
    this.applyProfile('fcp');
  }

  exportJson(): string {
    return JSON.stringify(
      { app: 'NewCaps', version: 1, profile: this.profile(), bindings: this.bindings() },
      null,
      2,
    );
  }

  importJson(raw: string): boolean {
    try {
      const parsed = JSON.parse(raw) as { bindings?: Partial<KeyMap> };
      if (!parsed.bindings || typeof parsed.bindings !== 'object') return false;
      const next = this.cloneMap(FCP_MAP);
      for (const def of SHORTCUT_DEFS) {
        const val = parsed.bindings[def.id];
        if (Array.isArray(val)) {
          next[def.id] = val.filter((x): x is string => typeof x === 'string' && x.length > 0);
        }
      }
      this.bindings.set(next);
      this.profile.set('custom');
      this.persist();
      return true;
    } catch {
      return false;
    }
  }

  match(combo: string): ShortcutActionId | null {
    const map = this.bindings();
    for (const def of SHORTCUT_DEFS) {
      if ((map[def.id] || []).includes(combo)) {
        return def.id;
      }
    }
    return null;
  }

  handle(e: KeyboardEvent, s: Studio, v: Viewer, zoom?: (dir: number) => void) {
    if (!s.ready() || e.defaultPrevented) return;

    if (e.key === 'Escape') {
      s.help.set(false);
      s.error.set('');
      return;
    }

    const combo = eventToCombo(e);
    if (!combo) return;

    const action = this.match(combo);

    if (s.help()) {
      if (action === 'openShortcuts') {
        s.help.set(false);
        e.preventDefault();
      }
      return;
    }

    // Allow Save even while cursor is inside a caption text field
    if (action === 'save') {
      e.preventDefault();
      void s.save();
      return;
    }

    if ((e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable=true]')) {
      return;
    }

    if (!action) return;

    switch (action) {
      case 'openShortcuts':
        s.help.set(true);
        break;
      case 'playPause':
        v.audition = false;
        v.toggle();
        break;
      case 'auditionRange':
        s.seek(s.state().inPoint);
        v.audition = true;
        s.playing.set(false);
        v.toggle();
        break;
      case 'shuttleBack':
        v.shuttle(-1);
        break;
      case 'shuttleStop':
        v.shuttle(0);
        break;
      case 'shuttleForward':
        v.shuttle(1);
        break;
      case 'framePrev':
        s.playing.set(false);
        s.seek(s.time() - s.frame());
        break;
      case 'frameNext':
        s.playing.set(false);
        s.seek(s.time() + s.frame());
        break;
      case 'jumpBack':
        s.playing.set(false);
        s.seek(s.time() - 1);
        break;
      case 'jumpForward':
        s.playing.set(false);
        s.seek(s.time() + 1);
        break;
      case 'toolSelect':
        s.tool.set('A');
        break;
      case 'toolBlade':
        s.tool.set('B');
        break;
      case 'toolTrim':
        s.tool.set('T');
        break;
      case 'toggleSnap':
        s.snap.update((x) => !x);
        break;
      case 'splitClip':
        s.split();
        break;
      case 'deleteClip':
        s.remove();
        break;
      case 'addMarker':
        s.marker();
        break;
      case 'setIn':
        s.change((d) => (d.inPoint = s.time()));
        break;
      case 'setOut':
        s.change((d) => (d.outPoint = s.time()));
        break;
      case 'zoomIn':
        zoom?.(1);
        break;
      case 'zoomOut':
        zoom?.(-1);
        break;
      case 'undo':
        s.history(false);
        break;
      case 'redo':
        s.history(true);
        break;
      case 'toggleBypass':
        s.bypass.set(!s.bypass());
        break;
      case 'toggleBrowser':
        s.left.set(!s.left());
        break;
      case 'toggleInspector':
        s.right.set(!s.right());
        break;
      default:
        return;
    }

    e.preventDefault();
  }
}