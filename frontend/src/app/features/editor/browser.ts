import { Component, inject, signal, effect, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Studio, Asset } from './studio';
import { painted, retext, range, looks, starters, neutral, conform, clip } from './timeline-model';

interface BinFolder {
  name: string;
  path: string;
  item_count: number;
}

interface BinFile {
  name: string;
  path: string;
  kind: 'audio' | 'video' | 'image' | 'font' | 'lut' | 'other';
  ext: string;
  size: number;
  modified: number;
  abs_path: string;
  stream_url: string;
}

interface BinListing {
  root: string;
  current_path: string;
  breadcrumbs: { name: string; path: string }[];
  folders: BinFolder[];
  files: BinFile[];
  all_folders: { name: string; path: string }[];
}

interface BinConfig {
  root: string;
  default_root: string;
  is_custom: boolean;
  exists: boolean;
}

@Component({
  selector: 'nc-browser',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="bar tabs">
      @for (t of ['Transcript', 'Audio', 'Bin', 'Effects']; track t) {
        <button [class.on]="s.browser() === t" (click)="openTab(t)">{{ t }}</button>
      }
    </div>

    @switch (s.browser()) {
      @case ('Transcript') {
        <div class="line find">
          <input placeholder="Find" [(ngModel)]="find" /><input
            placeholder="Replace"
            [(ngModel)]="replacement"
          /><button (click)="replace()">All</button>
        </div>
        <div class="scroll">
          <button (click)="reloadSource()">Restore source transcript</button>
          @for (c of s.state().caps; track $index; let i = $index) {
            @if (!find || c.text.toLowerCase().includes(find.toLowerCase())) {
              <section class="cue" [class.active]="i === s.active()">
                <div class="line">
                  <button (click)="s.seek(c.start); s.select('caps', i)">
                    <code>{{ s.stamp(c.start) }}</code>
                  </button>
                  <span class="spacer"></span>
                  <button (click)="s.split(s.time(), { kind: 'caps', index: i })">Split</button>
                  <button (click)="merge(i)">Merge</button>
                </div>
                <textarea
                  rows="2"
                  [id]="'cue' + i"
                  [ngModel]="c.text"
                  (focus)="s.selected.set({ kind: 'caps', index: i })"
                  (ngModelChange)="text(i, $event)"
                ></textarea>
                <div class="line">
                  @for (k of badges()[i]; track $index) {
                    <small class="badge">{{ k.text }}</small>
                  }
                </div>
              </section>
            }
          }
          <button (click)="add()">+ Caption at playhead</button>
        </div>
      }

      @case ('Audio') {
        <div class="scroll">
          <input
            #audio
            hidden
            type="file"
            accept=".mp3,.wav,.m4a,.aac,.ogg"
            (change)="upload(audio)"
          />
          <button class="primary" [disabled]="busy()" (click)="audio.click()">
            {{ busy() ? 'Importing…' : '+ Import audio' }}
          </button>
          <p>Drag a sound to A2 or A3, or add it at the playhead.</p>
          @for (a of s.assets(); track a.id) {
            <section
              class="sound"
              draggable="true"
              (dragstart)="$event.dataTransfer?.setData('text/plain', a.id)"
            >
              <strong>{{ a.name }}</strong>
              <audio
                controls
                preload="none"
                [src]="s.api.storageUrl + '/audio/' + a.id + '.m4a'"
              ></audio>
              <button (click)="s.add(a)">+ Music</button>
              <button (click)="s.add(a, 3)">+ SFX</button>
              <button (click)="erase(a)">Delete</button>
            </section>
          }
        </div>
      }

      @case ('Bin') {
        <div class="nc-bin-head">
          <div class="line">
            <input
              type="text"
              placeholder="Search universal files…"
              [ngModel]="binQuery()"
              (ngModelChange)="onBinSearch($event)"
            />
            <button
              type="button"
              [class.on]="binSettingsOpen()"
              title="Link a custom local folder on your PC"
              (click)="binSettingsOpen.set(!binSettingsOpen())"
            >
              ⚙
            </button>
          </div>

          @if (binSettingsOpen()) {
            <div class="nc-bin-config">
              <small>Linked local folder (shared across all projects)</small>
              <input
                type="text"
                placeholder="e.g. D:\Studio-Assets"
                [ngModel]="binPathInput()"
                (ngModelChange)="binPathInput.set($event)"
              />
              <div class="line">
                <button type="button" class="primary" [disabled]="binBusy()" (click)="saveBinPath()">
                  Link Folder
                </button>
                <button type="button" [disabled]="binBusy()" (click)="resetBinPath()">
                  Use Default
                </button>
              </div>
              @if (binConfig(); as cfg) {
                <small class="nc-bin-root-lbl" [title]="cfg.root">{{ cfg.root }}</small>
              }
            </div>
          }

          <div class="nc-chip-row">
            @for (k of binKinds; track k.id) {
              <button
                type="button"
                class="nc-mini-chip"
                [class.on]="binKind() === k.id"
                (click)="setBinKind(k.id)"
              >
                {{ k.label }}
              </button>
            }
          </div>

          <div class="line nc-bin-actions">
            <input #binUpload hidden type="file" multiple (change)="uploadToBin(binUpload)" />
            <button type="button" class="primary" [disabled]="binBusy()" (click)="binUpload.click()">
              {{ binBusy() ? 'Working…' : '+ Upload' }}
            </button>
            <button type="button" [disabled]="binBusy()" (click)="createBinFolder()">
              + Folder
            </button>
            <button type="button" title="Refresh folder" (click)="loadBin()">↻</button>
          </div>

          @if (binListing(); as list) {
            <div class="nc-bin-crumbs">
              @for (b of list.breadcrumbs; track b.path; let last = $last) {
                <button
                  type="button"
                  [class.on]="last"
                  (click)="navigateBin(b.path)"
                >
                  {{ b.name }}
                </button>
                @if (!last) {
                  <span class="nc-crumb-sep">/</span>
                }
              }
            </div>
          }

          @if (binNotice()) {
            <small class="nc-bin-note">{{ binNotice() }}</small>
          }
        </div>

        <div class="scroll nc-bin-scroll">
          @if (binLoading()) {
            <p>Loading Universal Bin…</p>
          } @else if (binListing(); as list) {
            @for (f of list.folders; track f.path) {
              <section class="nc-bin-folder">
                <button type="button" class="nc-bin-folder-main" (click)="navigateBin(f.path)">
                  <span class="material-symbols-outlined">folder</span>
                  <span class="nc-bin-name">{{ f.name }}</span>
                  <small>{{ f.item_count }}</small>
                </button>
                <button
                  type="button"
                  class="nc-bin-ico"
                  title="Rename folder"
                  (click)="renameBinItem(f.path, f.name)"
                >
                  ✎
                </button>
                <button
                  type="button"
                  class="nc-bin-ico"
                  title="Delete folder"
                  (click)="deleteBinItem(f.path, f.name, true)"
                >
                  ×
                </button>
              </section>
            }

            @for (item of list.files; track item.path) {
              <section class="sound nc-bin-file">
                <div class="nc-bin-file-top">
                  <span class="material-symbols-outlined nc-bin-kind-ico">
                    {{ iconForKind(item.kind) }}
                  </span>
                  <strong class="nc-bin-name" [title]="item.path">{{ item.name }}</strong>
                  <small>{{ formatBytes(item.size) }}</small>
                </div>

                @if (item.kind === 'audio') {
                  <audio controls preload="none" [src]="binFileUrl(item.path)"></audio>
                } @else if (item.kind === 'image') {
                  <img
                    class="nc-bin-thumb"
                    loading="lazy"
                    [src]="binFileUrl(item.path)"
                    [alt]="item.name"
                  />
                } @else if (item.kind === 'video' && previewPath() === item.path) {
                  <video
                    class="nc-bin-video"
                    controls
                    preload="metadata"
                    [src]="binFileUrl(item.path)"
                  ></video>
                }

                <div class="nc-bin-file-btns">
                  @if (item.kind === 'audio') {
                    <button
                      type="button"
                      [disabled]="binBusy()"
                      (click)="addBinAudio(item, 2)"
                    >
                      + Music
                    </button>
                    <button
                      type="button"
                      [disabled]="binBusy()"
                      (click)="addBinAudio(item, 3)"
                    >
                      + SFX
                    </button>
                  } @else if (item.kind === 'font') {
                    <button
                      type="button"
                      class="primary"
                      [disabled]="binBusy()"
                      (click)="useBinFont(item)"
                    >
                      Use Font
                    </button>
                  } @else if (item.kind === 'video') {
                    <button
                      type="button"
                      [class.on]="previewPath() === item.path"
                      (click)="toggleVideoPreview(item.path)"
                    >
                      {{ previewPath() === item.path ? 'Hide' : 'Preview' }}
                    </button>
                  }

                  <button
                    type="button"
                    title="Copy local Windows path"
                    (click)="copyPath(item.abs_path)"
                  >
                    Path
                  </button>
                  <button
                    type="button"
                    title="Rename file"
                    (click)="renameBinItem(item.path, item.name)"
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    title="Move to another folder"
                    (click)="moveBinItem(item)"
                  >
                    ↪
                  </button>
                  <button
                    type="button"
                    title="Delete file"
                    (click)="deleteBinItem(item.path, item.name, false)"
                  >
                    ×
                  </button>
                </div>
              </section>
            }

            @if (!list.folders.length && !list.files.length) {
              <p>
                This folder is empty. Click <strong>+ Upload</strong> to drop evergreen SFX, music,
                logos, fonts, or B-roll here, or click <strong>⚙</strong> to link an existing folder
                on your PC.
              </p>
            }
          }
        </div>
      }

      @default {
        <div class="scroll effects">
          <h4>Caption styles</h4>
          @for (p of styles; track p[0]) {
            <button (click)="s.patch(p[1])">{{ p[0] }}</button>
          }
          @for (p of s.presets(); track p.id) {
            <button (click)="use(p.config)">★ {{ p.name }}</button>
          }
          <h4>Color looks</h4>
          @for (l of names; track l) {
            <button (click)="look(l)">{{ l }}</button>
          }
          <h4>Transitions · select V1</h4>
          @for (k of ['fadeIn', 'fadeOut', 'dissolve']; track k) {
            <button (click)="transition(k)">{{ k }} · 0.5s</button>
          }
        </div>
      }
    }
  `,
})
export class BrowserPanel {
  s = inject(Studio);
  find = '';
  replacement = '';
  busy = signal(false);
  styles = Object.entries(starters);
  names = Object.keys(looks);

  // M5: Universal Local Bin state
  readonly binKinds = [
    { id: 'all', label: 'All' },
    { id: 'audio', label: 'Audio' },
    { id: 'video', label: 'Video' },
    { id: 'image', label: 'Image' },
    { id: 'font', label: 'Fonts' },
  ] as const;

  binConfig = signal<BinConfig | null>(null);
  binListing = signal<BinListing | null>(null);
  binPath = signal('');
  binPathInput = signal('');
  binQuery = signal('');
  binKind = signal<'all' | 'audio' | 'video' | 'image' | 'font'>('all');
  binSettingsOpen = signal(false);
  binLoading = signal(false);
  binBusy = signal(false);
  binNotice = signal('');
  previewPath = signal('');
  private binLoadedOnce = false;
  private searchTimer = 0;

  constructor() {
    effect(() => {
      const i = this.s.active();
      if (i >= 0 && this.s.playing())
        requestAnimationFrame(() =>
          document.getElementById('cue' + i)?.scrollIntoView({ block: 'nearest' }),
        );
    });
  }

  badges = computed(() => {
    const d = this.s.state();
    return d.caps.map((c) => painted(c, d.style).words.filter((w) => w.emphasis));
  });

  openTab(t: string) {
    this.s.browser.set(t);
    if (t === 'Bin' && !this.binLoadedOnce) {
      this.binLoadedOnce = true;
      void this.initBin();
    }
  }

  private async initBin() {
    try {
      const cfg = (await this.s.request('/universal-bin/config')) as BinConfig;
      this.binConfig.set(cfg);
      this.binPathInput.set(cfg.is_custom ? cfg.root : '');
      await this.loadBin();
    } catch (e) {
      this.s.fail(e);
    }
  }

  async loadBin() {
    this.binLoading.set(true);
    try {
      const qs = new URLSearchParams({
        path: this.binPath(),
        q: this.binQuery(),
        kind: this.binKind(),
      });
      const data = (await this.s.request('/universal-bin/items?' + qs.toString())) as BinListing;
      this.binListing.set(data);
    } catch (e) {
      this.s.fail(e);
    } finally {
      this.binLoading.set(false);
    }
  }

  navigateBin(path: string) {
    this.binPath.set(path);
    this.previewPath.set('');
    void this.loadBin();
  }

  onBinSearch(q: string) {
    this.binQuery.set(q);
    clearTimeout(this.searchTimer);
    this.searchTimer = window.setTimeout(() => void this.loadBin(), 180);
  }

  setBinKind(k: 'all' | 'audio' | 'video' | 'image' | 'font') {
    this.binKind.set(k);
    void this.loadBin();
  }

  async saveBinPath() {
    this.binBusy.set(true);
    this.binNotice.set('');
    try {
      const cfg = (await this.s.request('/universal-bin/config', 'PUT', {
        path: this.binPathInput(),
        create_if_missing: true,
      })) as BinConfig;
      this.binConfig.set(cfg);
      this.binPath.set('');
      this.binSettingsOpen.set(false);
      this.binNotice.set(`Linked to ${cfg.root}`);
      await this.loadBin();
    } catch (e) {
      this.s.fail(e);
    } finally {
      this.binBusy.set(false);
    }
  }

  async resetBinPath() {
    this.binPathInput.set('');
    await this.saveBinPath();
  }

  async createBinFolder() {
    const name = prompt('New folder name');
    if (!name?.trim()) return;
    this.binBusy.set(true);
    try {
      await this.s.request('/universal-bin/folder', 'POST', {
        parent: this.binPath(),
        name: name.trim(),
      });
      await this.loadBin();
    } catch (e) {
      this.s.fail(e);
    } finally {
      this.binBusy.set(false);
    }
  }

  async uploadToBin(input: HTMLInputElement) {
    const files = Array.from(input.files || []);
    input.value = '';
    if (!files.length) return;
    this.binBusy.set(true);
    this.binNotice.set('');
    try {
      for (const file of files) {
        const form = new FormData();
        form.append('file', file);
        form.append('path', this.binPath());
        await this.s.request('/universal-bin/upload', 'POST', form);
      }
      this.binNotice.set(`Added ${files.length} file${files.length === 1 ? '' : 's'} to Universal Bin.`);
      await this.loadBin();
    } catch (e) {
      this.s.fail(e);
    } finally {
      this.binBusy.set(false);
    }
  }

  async renameBinItem(path: string, currentName: string) {
    const next = prompt('Rename item', currentName);
    if (!next?.trim() || next.trim() === currentName) return;
    this.binBusy.set(true);
    try {
      await this.s.request('/universal-bin/rename', 'PATCH', {
        path,
        new_name: next.trim(),
      });
      await this.loadBin();
    } catch (e) {
      this.s.fail(e);
    } finally {
      this.binBusy.set(false);
    }
  }

  async moveBinItem(item: BinFile) {
    const list = this.binListing();
    const choices = (list?.all_folders || []).map((f) => f.path || '(root)').join(', ');
    const dest = prompt(`Move "${item.name}" to folder (leave blank for root).\nAvailable: ${choices}`, '');
    if (dest === null) return;
    const cleanDest = dest.trim() === '(root)' ? '' : dest.trim();
    this.binBusy.set(true);
    try {
      await this.s.request('/universal-bin/move', 'POST', {
        path: item.path,
        dest_folder: cleanDest,
      });
      await this.loadBin();
    } catch (e) {
      this.s.fail(e);
    } finally {
      this.binBusy.set(false);
    }
  }

  async deleteBinItem(path: string, name: string, isFolder: boolean) {
    const msg = isFolder
      ? `Delete folder "${name}" and everything inside it from your disk?`
      : `Delete "${name}" from your Universal Bin folder?`;
    if (!confirm(msg)) return;
    this.binBusy.set(true);
    try {
      await this.s.request('/universal-bin/item?path=' + encodeURIComponent(path), 'DELETE');
      if (this.previewPath() === path) this.previewPath.set('');
      await this.loadBin();
    } catch (e) {
      this.s.fail(e);
    } finally {
      this.binBusy.set(false);
    }
  }

  async addBinAudio(item: BinFile, track: 2 | 3) {
    this.binBusy.set(true);
    this.binNotice.set('');
    try {
      const staged = (await this.s.request('/universal-bin/stage-audio', 'POST', {
        path: item.path,
      })) as Asset;
      await this.s.refresh();
      this.s.add(staged, track);
      this.binNotice.set(`Added "${item.name}" to A${track}.`);
    } catch (e) {
      this.s.fail(e);
    } finally {
      this.binBusy.set(false);
    }
  }

  async useBinFont(item: BinFile) {
    this.binBusy.set(true);
    this.binNotice.set('');
    try {
      const face = (await this.s.request('/universal-bin/install-font', 'POST', {
        path: item.path,
      })) as { id: string; label?: string; name: string };
      await this.s.fonts.refresh();
      const alias = await this.s.fonts.use(face.id);
      this.s.patch({ fontId: face.id, fontFamily: alias });
      this.binNotice.set(`Applied font "${face.label || face.name}".`);
    } catch (e) {
      this.s.fail(e);
    } finally {
      this.binBusy.set(false);
    }
  }

  toggleVideoPreview(path: string) {
    this.previewPath.set(this.previewPath() === path ? '' : path);
  }

  async copyPath(absPath: string) {
    try {
      await navigator.clipboard.writeText(absPath);
      this.binNotice.set('Copied local path to clipboard.');
    } catch {
      this.binNotice.set(absPath);
    }
  }

  binFileUrl(relPath: string): string {
    return this.s.api.baseUrl + '/universal-bin/file?path=' + encodeURIComponent(relPath);
  }

  iconForKind(kind: BinFile['kind']): string {
    switch (kind) {
      case 'audio':
        return 'music_note';
      case 'video':
        return 'movie';
      case 'image':
        return 'image';
      case 'font':
        return 'font_download';
      case 'lut':
        return 'palette';
      default:
        return 'draft';
    }
  }

  formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  async reloadSource() {
    if (
      !confirm(
        'Replace edited captions with the latest source transcript, mapped through the video edits?',
      )
    )
      return;
    try {
      const source = await this.s.request('/captions/' + this.s.project()!.id);
      this.s.change((d) => {
        const v = clip(this.s.project()!.duration!);
        const raw = { ...d, video: [v], caps: source };
        d.caps = d.video.flatMap((c) => {
          const from = { ...raw, video: [{ ...v, id: c.id }] };
          const dest = { ...d, video: [c] };
          conform(from, dest);
          const at = this.s.story().find((x) => x.id === c.id)!.at;
          return dest.caps.map((c) => range(c, c.start + at, c.end + at));
        });
      });
    } catch (e) {
      this.s.fail(e);
    }
  }

  add() {
    const start = this.s.time(),
      end = Math.min(start + 2, this.s.duration());
    if (end <= start) return;
    this.s.change((d) => {
      const c = { start, end, text: '', words: [] };
      retext(c, 'New caption');
      d.caps.push(c);
      d.caps.sort((a, b) => a.start - b.start);
    });
  }

  text(i: number, t: string) {
    this.s.change((d) => retext(d.caps[i], t), 'text' + i);
  }

  replace() {
    if (!this.find) return;
    const term = this.find.toLowerCase();
    this.s.change((d) => {
      for (const c of d.caps) {
        let rest = c.text,
          result = '',
          i = 0;
        while ((i = rest.toLowerCase().indexOf(term)) >= 0) {
          result += rest.slice(0, i) + this.replacement;
          rest = rest.slice(i + term.length);
        }
        if (result + rest !== c.text) retext(c, result + rest);
      }
    });
  }

  merge(i: number) {
    if (!this.s.state().caps[i + 1]) return;
    this.s.change((d) => {
      const a = d.caps[i],
        b = d.caps[i + 1];
      a.text += ' ' + b.text;
      a.end = b.end;
      a.words.push(...b.words);
      d.caps.splice(i + 1, 1);
    });
  }

  async upload(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    this.busy.set(true);
    const body = new FormData();
    body.append('file', file);
    try {
      await this.s.request('/audio', 'POST', body);
      await this.s.refresh();
    } catch (e) {
      this.s.fail(e);
    } finally {
      input.value = '';
      this.busy.set(false);
    }
  }

  async erase(a: Asset) {
    if (!confirm('Delete ' + a.name + ' from the local bin?')) return;
    try {
      await this.s.save();
      await this.s.request('/audio/' + a.id, 'DELETE');
      await this.s.refresh();
    } catch (e) {
      this.s.fail(e);
    }
  }

  async use(p: (typeof starters)[string]) {
    const copy = { ...p };
    await this.s.face(copy);
    this.s.patch(copy);
  }

  look(l: string) {
    this.s.bypass.set(false);
    this.s.change((d) => (d.grade = { ...neutral, ...looks[l] }));
    this.s.tab.set('Color');
  }

  transition(k: string) {
    const sel = this.s.selected();
    if (sel.kind !== 'video' || (k === 'dissolve' && !sel.index)) {
      this.s.error.set('Select a video clip. A dissolve needs a preceding clip.');
      return;
    }
    this.s.change((d) => Object.assign(d.video[sel.index], { [k]: 0.5 }), '', k === 'dissolve');
  }
}