import { Component, HostListener, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NcLogoComponent } from '../../core/components/nc-logo.component';
import { BrowserPanel } from './browser';
import { Inspector } from './inspector';
import {
  ShortcutActionId,
  ShortcutCategory,
  ShortcutDef,
  ShortcutService,
  eventToCombo,
  formatCombo,
} from './shortcuts';
import { Studio } from './studio';
import { Timeline } from './timeline';
import { ProjectTemplate } from './timeline-model';
import { Viewer } from './viewer';

@Component({
  selector: 'app-editor',
  standalone: true,
  imports: [RouterLink, FormsModule, NcLogoComponent, Inspector, BrowserPanel, Viewer, Timeline],
  providers: [Studio],
  template: `
    <div class="studio">
      <header class="bar top">
        <a routerLink="/projects" title="Back to Projects Library" data-nc-logo-done="1">
          <nc-logo [size]="24" />
          <span>NewCaps</span>
        </a>
        <button
          [class.on]="s.left()"
          [title]="'Browser (' + shortcuts.primaryLabel('toggleBrowser') + ')'"
          (click)="s.toggleLeft()"
        >
          Browser
        </button>
        <button
          (click)="s.history()"
          [title]="'Undo (' + shortcuts.primaryLabel('undo') + ')'"
        >
          ↶
        </button>
        <button
          (click)="s.history(true)"
          [title]="'Redo (' + shortcuts.primaryLabel('redo') + ')'"
        >
          ↷
        </button>
        @for (t of toolButtons; track t.code) {
          <button
            [class.on]="s.tool() === t.code"
            [title]="t.name + ' (' + shortcuts.primaryLabel(t.action) + ')'"
            (click)="s.tool.set(t.code)"
          >
            {{ t.code }}
          </button>
        }
        <button
          [title]="'Zoom timeline out (' + shortcuts.primaryLabel('zoomOut') + ')'"
          (click)="zoom(-1)"
        >
          −
        </button>
        <button
          [title]="'Zoom timeline in (' + shortcuts.primaryLabel('zoomIn') + ')'"
          (click)="zoom(1)"
        >
          +
        </button>

        <span class="spacer"></span>

        <!-- Inline Project Rename -->
        @if (renamingProject()) {
          <input
            class="nc-title-input"
            type="text"
            [ngModel]="projectTitleDraft()"
            (ngModelChange)="projectTitleDraft.set($event)"
            (keydown.enter)="commitProjectRename()"
            (keydown.escape)="renamingProject.set(false)"
            (blur)="commitProjectRename()"
            autofocus
          />
        } @else {
          <button
            type="button"
            class="nc-title-btn"
            title="Click to rename project"
            (click)="startProjectRename()"
          >
            <strong>{{ s.project()?.name }}</strong>
            <span class="nc-title-edit">✎</span>
          </button>
        }

        <span class="spacer"></span>

        <button
          title="Save as Template or apply a saved template"
          [class.on]="s.templatesModal()"
          (click)="openTemplates()"
        >
          Templates
        </button>
        <button
          [title]="'Keyboard shortcuts (' + shortcuts.primaryLabel('openShortcuts') + ')'"
          (click)="openShortcuts()"
        >
          ?
        </button>
        <button
          [title]="'Save (' + shortcuts.primaryLabel('save') + ')'"
          (click)="s.save()"
        >
          Save · {{ s.status() }}
        </button>
        <button
          [class.on]="s.right()"
          [title]="'Inspector (' + shortcuts.primaryLabel('toggleInspector') + ')'"
          (click)="s.toggleRight()"
        >
          Inspector
        </button>
        <button class="primary" (click)="openShare()">
          ↑ Share
        </button>
      </header>

      @if (s.ready()) {
        <div class="work">
          @if (s.left() || s.right()) {
            <div
              class="nc-mobile-sheet-backdrop"
              (click)="s.closeDrawersIfCompact()"
              aria-hidden="true"
            ></div>
          }
          @if (s.left()) {
            <nc-browser />
          }
          <nc-viewer />
          <nc-inspector [style.display]="s.right() ? 'flex' : 'none'" />
        </div>
        <nc-timeline />
      }

      @if (s.error()) {
        <button class="alert" (click)="s.error.set('')">{{ s.error() }} ×</button>
      }

      <!-- M6: Clear Liquid Glass Templates Modal -->
      @if (s.templatesModal()) {
        <div class="scrim" (click)="s.templatesModal.set(false)">
          <section class="nc-tpl-modal" (click)="$event.stopPropagation()">
            <div class="nc-sc-head">
              <div>
                <h3>Studio Templates</h3>
                <p class="nc-sc-sub">
                  Save your caption style, color grade, aspect ratio, and mixer as a reusable template.
                </p>
              </div>
              <button
                type="button"
                class="nc-sc-close"
                (click)="s.templatesModal.set(false)"
              >
                ×
              </button>
            </div>

            <div class="nc-tpl-savebox">
              <input
                type="text"
                placeholder="Template name (e.g. Vertical Reels Master)..."
                [ngModel]="tplName()"
                (ngModelChange)="tplName.set($event)"
              />
              <input
                type="text"
                placeholder="Short note (optional)..."
                [ngModel]="tplDesc()"
                (ngModelChange)="tplDesc.set($event)"
              />
              <button
                type="button"
                class="primary"
                [disabled]="tplBusy() || !tplName().trim()"
                (click)="saveTemplate()"
              >
                {{ tplBusy() ? 'Saving…' : '+ Save Active Timeline as Template' }}
              </button>
            </div>

            @if (tplNote()) {
              <div class="nc-sc-note">{{ tplNote() }}</div>
            }

            <div class="nc-sc-body">
              @for (tpl of s.templates(); track tpl.id) {
                <div class="nc-tpl-row">
                  <div class="nc-tpl-info">
                    <strong>{{ tpl.name }}</strong>
                    @if (tpl.description) {
                      <small class="nc-tpl-desc">{{ tpl.description }}</small>
                    }
                    <div class="nc-tpl-chips">
                      <span>{{ tpl.aspect_ratio }}</span>
                      <span>{{ tpl.resolution }}</span>
                      <span>{{ tpl.fps }} fps</span>
                      <span>{{ tpl.config.style?.preset || 'custom' }}</span>
                    </div>
                  </div>
                  <div class="nc-tpl-btns">
                    <button
                      type="button"
                      class="primary"
                      [disabled]="tplBusy()"
                      (click)="applyTpl(tpl)"
                    >
                      Apply
                    </button>
                    <button
                      type="button"
                      title="Rename template"
                      [disabled]="tplBusy()"
                      (click)="renameTpl(tpl)"
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      title="Delete template"
                      [disabled]="tplBusy()"
                      (click)="deleteTpl(tpl)"
                    >
                      ×
                    </button>
                  </div>
                </div>
              } @empty {
                <p>No saved templates yet. Give your current setup a name above to save your first template.</p>
              }
            </div>

            <div class="nc-sc-foot">
              <span class="spacer"></span>
              <button type="button" class="primary" (click)="s.templatesModal.set(false)">
                Done
              </button>
            </div>
          </section>
        </div>
      }

      <!-- M3: Clear Liquid Glass Customizable Shortcuts Modal -->
      @if (s.help()) {
        <div class="scrim" (click)="closeShortcuts()">
          <section class="nc-shortcuts-modal" (click)="$event.stopPropagation()">
            <div class="nc-sc-head">
              <div>
                <h3>Keyboard Shortcuts</h3>
                <p class="nc-sc-sub">
                  Click any keycap to rebind · changes save automatically.
                </p>
              </div>
              <button type="button" class="nc-sc-close" (click)="closeShortcuts()">×</button>
            </div>

            <div class="nc-sc-profiles">
              <small>Keymap</small>
              @for (p of shortcuts.profiles; track p.id) {
                <button
                  type="button"
                  [class.on]="shortcuts.profile() === p.id"
                  (click)="applyProfile(p.id)"
                >
                  {{ p.name }}
                </button>
              }
              @if (shortcuts.profile() === 'custom') {
                <span class="nc-sc-custom-tag">Custom</span>
              }
            </div>

            <div class="nc-sc-toolbar">
              <input
                type="text"
                placeholder="Search action or key (e.g. blade, undo, Ctrl+S)..."
                [ngModel]="shortcutQuery()"
                (ngModelChange)="shortcutQuery.set($event)"
              />
              <div class="nc-sc-cats">
                @for (c of categories; track c) {
                  <button
                    type="button"
                    [class.on]="shortcutCat() === c"
                    (click)="shortcutCat.set(c)"
                  >
                    {{ c }}
                  </button>
                }
              </div>
            </div>

            @if (pendingConflict(); as conf) {
              <div class="nc-sc-conflict">
                <span>
                  <kbd>{{ formatCombo(conf.combo) }}</kbd> is already assigned to
                  <strong>{{ conf.conflict.label }}</strong>.
                </span>
                <div class="nc-sc-conflict-btns">
                  <button type="button" class="primary" (click)="resolveConflict(true)">
                    Replace
                  </button>
                  <button type="button" (click)="resolveConflict(false)">Cancel</button>
                </div>
              </div>
            }

            @if (shortcutNote()) {
              <div class="nc-sc-note">{{ shortcutNote() }}</div>
            }

            <div class="nc-sc-body">
              <table>
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Binding</th>
                    <th style="width: 72px; text-align: right">Edit</th>
                  </tr>
                </thead>
                <tbody>
                  @for (d of filteredShortcuts(); track d.id) {
                    <tr [class.nc-sc-row-rec]="recordingId() === d.id">
                      <td>
                        <div class="nc-sc-action">{{ d.label }}</div>
                        <small class="nc-sc-cat-lbl">{{ d.category }}</small>
                      </td>
                      <td>
                        <button
                          type="button"
                          class="nc-sc-bind-btn"
                          [class.recording]="recordingId() === d.id"
                          (click)="startRecord(d.id)"
                        >
                          @if (recordingId() === d.id) {
                            <span class="nc-sc-rec-pulse">Press keys… (Esc)</span>
                          } @else if (shortcuts.keysFor(d.id).length) {
                            @for (k of shortcuts.keysFor(d.id); track k) {
                              <kbd>{{ formatCombo(k) }}</kbd>
                            }
                          } @else {
                            <span class="nc-sc-unbound">Click to bind</span>
                          }
                        </button>
                      </td>
                      <td style="text-align: right; white-space: nowrap">
                        <button
                          type="button"
                          class="nc-sc-mini"
                          title="Reset to default"
                          (click)="shortcuts.resetOne(d.id)"
                        >
                          ↺
                        </button>
                        <button
                          type="button"
                          class="nc-sc-mini"
                          title="Clear binding"
                          (click)="shortcuts.clearBinding(d.id)"
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            <div class="nc-sc-foot">
              <button type="button" (click)="exportShortcuts()">Export JSON</button>
              <input
                hidden
                #scImport
                type="file"
                accept=".json,application/json"
                (change)="importShortcuts(scImport)"
              />
              <button type="button" (click)="scImport.click()">Import JSON</button>
              <button type="button" (click)="resetAllShortcuts()">Reset Defaults</button>
              <span class="spacer"></span>
              <button type="button" class="primary" (click)="closeShortcuts()">Done</button>
            </div>
          </section>
        </div>
      }
    </div>
  `,
})
export class EditorComponent {
  s = inject(Studio);
  route = inject(ActivatedRoute);
  shortcuts = inject(ShortcutService);
  formatCombo = formatCombo;

  @ViewChild(Viewer) view!: Viewer;
  @ViewChild(Timeline) timeline?: Timeline;

  readonly toolButtons = [
    { code: 'A', name: 'Select tool', action: 'toolSelect' as ShortcutActionId },
    { code: 'B', name: 'Blade tool', action: 'toolBlade' as ShortcutActionId },
    { code: 'T', name: 'Trim tool', action: 'toolTrim' as ShortcutActionId },
  ];

  readonly categories: ('All' | ShortcutCategory)[] = [
    'All',
    'Playback',
    'Tools & Timeline',
    'Workspace',
  ];

  // Inline project title rename
  renamingProject = signal(false);
  projectTitleDraft = signal('');

  // Templates modal state
  tplName = signal('');
  tplDesc = signal('');
  tplBusy = signal(false);
  tplNote = signal('');

  // Shortcuts modal state
  shortcutQuery = signal('');
  shortcutCat = signal<'All' | ShortcutCategory>('All');
  recordingId = signal<ShortcutActionId | null>(null);
  pendingConflict = signal<{
    target: ShortcutActionId;
    combo: string;
    conflict: ShortcutDef;
  } | null>(null);
  shortcutNote = signal('');

  filteredShortcuts = computed(() => {
    const q = this.shortcutQuery().trim().toLowerCase();
    const cat = this.shortcutCat();
    const map = this.shortcuts.bindings();

    return this.shortcuts.defs.filter((d) => {
      if (cat !== 'All' && d.category !== cat) return false;
      if (!q) return true;
      const keysText = (map[d.id] || []).map(formatCombo).join(' ').toLowerCase();
      return (
        d.label.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        keysText.includes(q)
      );
    });
  });

  zoom(dir: number) {
    const t = this.timeline;
    if (t) t.zoom.set(Math.max(1, Math.min(t.maxZoom(), t.zoom() * 1.5 ** dir)));
  }

  openShare() {
    this.s.right.set(true);
    if (window.innerWidth <= 820) this.s.left.set(false);
    this.s.tab.set('Export');
  }

  startProjectRename() {
    const name = this.s.project()?.name || '';
    this.projectTitleDraft.set(name);
    this.renamingProject.set(true);
  }

  async commitProjectRename() {
    if (!this.renamingProject()) return;
    this.renamingProject.set(false);
    await this.s.renameProject(this.projectTitleDraft());
  }

  openTemplates() {
    this.tplNote.set('');
    this.tplName.set((this.s.project()?.name || 'My') + ' Template');
    this.tplDesc.set('');
    this.s.templatesModal.set(true);
    void this.s.refresh();
  }

  async saveTemplate() {
    this.tplBusy.set(true);
    this.tplNote.set('');
    try {
      await this.s.saveAsTemplate(this.tplName(), this.tplDesc());
      this.tplNote.set(`Saved template "${this.tplName().trim()}".`);
      this.tplName.set('');
      this.tplDesc.set('');
    } catch (e) {
      this.tplNote.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.tplBusy.set(false);
    }
  }

  async applyTpl(tpl: ProjectTemplate) {
    this.tplBusy.set(true);
    this.tplNote.set('');
    try {
      await this.s.applyTemplate(tpl);
      this.tplNote.set(`Applied "${tpl.name}" to current timeline (Ctrl+Z to undo).`);
    } catch (e) {
      this.tplNote.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.tplBusy.set(false);
    }
  }

  async renameTpl(tpl: ProjectTemplate) {
    const next = prompt('Rename template', tpl.name);
    if (!next?.trim() || next.trim() === tpl.name) return;
    this.tplBusy.set(true);
    try {
      await this.s.renameTemplate(tpl.id, next.trim());
    } catch (e) {
      this.tplNote.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.tplBusy.set(false);
    }
  }

  async deleteTpl(tpl: ProjectTemplate) {
    if (!confirm(`Delete template "${tpl.name}"?`)) return;
    this.tplBusy.set(true);
    try {
      await this.s.deleteTemplate(tpl.id);
    } catch (e) {
      this.tplNote.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.tplBusy.set(false);
    }
  }

  openShortcuts() {
    this.recordingId.set(null);
    this.pendingConflict.set(null);
    this.shortcutNote.set('');
    this.s.help.set(true);
  }

  closeShortcuts() {
    this.recordingId.set(null);
    this.pendingConflict.set(null);
    this.s.help.set(false);
  }

  startRecord(id: ShortcutActionId) {
    this.pendingConflict.set(null);
    this.shortcutNote.set('');
    this.recordingId.set(this.recordingId() === id ? null : id);
  }

  applyProfile(id: 'fcp' | 'davinci' | 'premiere') {
    this.recordingId.set(null);
    this.pendingConflict.set(null);
    this.shortcuts.applyProfile(id);
    this.shortcutNote.set(
      `Loaded ${this.shortcuts.profiles.find((p) => p.id === id)?.name} keymap.`,
    );
  }

  resolveConflict(replace: boolean) {
    const conf = this.pendingConflict();
    if (conf && replace) {
      this.shortcuts.setBinding(conf.target, conf.combo, true);
    }
    this.pendingConflict.set(null);
  }

  resetAllShortcuts() {
    this.recordingId.set(null);
    this.pendingConflict.set(null);
    this.shortcuts.resetAll();
    this.shortcutNote.set('Restored default NewCaps shortcuts.');
  }

  exportShortcuts() {
    const blob = new Blob([this.shortcuts.exportJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'newcaps-shortcuts.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  async importShortcuts(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const text = await file.text();
    if (this.shortcuts.importJson(text)) {
      this.shortcutNote.set('Imported shortcut profile.');
    } else {
      this.shortcutNote.set('Invalid shortcut JSON file.');
    }
  }

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id')!;
    const tplId = this.route.snapshot.queryParamMap.get('template');
    void this.s.open(id, tplId);
  }

  @HostListener('window:keydown', ['$event'])
  key(e: KeyboardEvent) {
    if (this.s.templatesModal()) {
      if (e.key === 'Escape') this.s.templatesModal.set(false);
      return;
    }

    const rec = this.recordingId();
    if (rec && this.s.help()) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        this.recordingId.set(null);
        return;
      }
      const combo = eventToCombo(e);
      if (!combo) return;

      const conflict = this.shortcuts.findConflict(combo, rec);
      this.recordingId.set(null);
      if (conflict) {
        this.pendingConflict.set({ target: rec, combo, conflict });
      } else {
        this.shortcuts.setBinding(rec, combo, false);
      }
      return;
    }

    this.shortcuts.handle(e, this.s, this.view, (d) => this.zoom(d));
  }

  @HostListener('window:beforeunload', ['$event'])
  warn(e: BeforeUnloadEvent) {
    if (this.s.ready() && this.s.status() !== 'Saved') {
      void this.s.save();
      e.preventDefault();
      e.returnValue = true;
    }
  }

  ngOnDestroy() {
    if (this.s.status() === 'Unsaved') void this.s.save();
  }
}