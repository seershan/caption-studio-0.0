import { Component, OnInit, inject, signal, computed, ViewChild, ElementRef } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { VideoService } from '../../core/services/video.service';
import { CaptionService } from '../../core/services/caption.service';
import {
  ExportAspectRatio,
  ExportResolution,
  ExportService,
  SubtitleFormat,
} from '../../core/services/export.service';
import { Project } from '../../core/models/project.model';
import { CaptionSegment, JobStatus } from '../../core/models/caption.model';
import {
  AnimationPreset,
  CaptionStyle,
  PRESET_DEFAULTS,
} from '../../core/models/style.model';

@Component({
  selector: 'app-editor',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="min-h-screen flex flex-col gap-gutter-md p-gutter-md">
      <!-- Studio Contextual Top Bar -->
      <header class="flex flex-wrap items-center justify-between gap-gutter-md rounded-full bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-light-surface-container-lowest/90 shadow-lg px-gutter-lg py-2.5">
        <div class="flex items-center gap-gutter-md">
          <a
            routerLink="/projects"
            aria-label="Back to projects"
            class="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low border border-light-outline-variant/60 text-light-on-surface hover:bg-light-surface-container transition-colors duration-state-change"
          >
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
          </a>
          <div class="flex flex-col">
            <h1 class="font-title text-title-md text-light-on-surface">
              {{ project()?.name || 'Caption Studio' }}
            </h1>
            <span class="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {{ captions().length }} captions · {{ project()?.width }}×{{ project()?.height }} ({{ project()?.aspect_ratio }})
              @if (saveStatus()) {
                · <strong class="text-accent-teal">{{ saveStatus() }}</strong>
              }
            </span>
          </div>
        </div>

        <div class="flex items-center gap-gutter-sm">
          <button
            type="button"
            [disabled]="isSaving()"
            (click)="saveCaptions()"
            class="inline-flex items-center justify-center gap-gutter-xs rounded-full bg-light-surface-container-lowest/80 backdrop-blur-xl border border-light-outline-variant/70 text-light-on-surface px-gutter-md py-2 font-label text-label-md hover:bg-light-surface-container-low disabled:opacity-50 transition-colors cursor-pointer"
          >
            <span class="material-symbols-outlined text-label-lg" aria-hidden="true">save</span>
            <span>{{ isSaving() ? 'Saving...' : 'Save' }}</span>
          </button>

          <button
            type="button"
            [disabled]="!captions().length || isExportingSub()"
            (click)="downloadSubtitle('srt')"
            class="inline-flex items-center justify-center gap-gutter-xs rounded-full bg-light-surface-container-lowest/80 backdrop-blur-xl border border-light-outline-variant/70 text-light-on-surface px-gutter-md py-2 font-label text-label-md hover:bg-light-surface-container-low disabled:opacity-50 transition-colors cursor-pointer"
          >
            <span class="material-symbols-outlined text-label-lg" aria-hidden="true">subtitles</span>
            <span>Download SRT</span>
          </button>

          <button
            type="button"
            (click)="inspectorTab.set('export')"
            class="inline-flex items-center justify-center gap-gutter-xs rounded-full bg-light-primary text-light-on-primary px-gutter-lg py-2 font-label text-label-lg shadow-md hover:bg-light-primary-container transition-colors cursor-pointer"
          >
            <span class="material-symbols-outlined text-label-lg" aria-hidden="true">download</span>
            <span>Export Video</span>
          </button>
        </div>
      </header>

      <!-- 3-Pane Studio Workspace -->
      <div class="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-stretch">
        <!-- Left Pane: Caption Segments -->
        <aside class="lg:col-span-4 rounded-xl bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-light-surface-container-lowest/90 shadow-lg p-gutter-md flex flex-col gap-gutter-md max-h-[600px]">
          <div class="flex items-center justify-between gap-gutter-sm">
            <h2 class="font-title text-title-md text-light-on-surface">Caption Segments</h2>
            <span class="rounded-full bg-light-surface-container-low px-2.5 py-0.5 font-mono text-mono-sm text-light-primary tabular-nums">
              {{ captions().length }} lines
            </span>
          </div>

          <div class="flex-1 overflow-y-auto flex flex-col gap-gutter-sm pr-1">
            @for (cap of captions(); track $index) {
              <div
                class="rounded-lg border p-3 flex flex-col gap-gutter-xs transition-colors duration-state-change"
                [class.bg-light-surface-container-lowest]="activeCaption() === cap"
                [class.border-light-primary/60]="activeCaption() === cap"
                [class.shadow-sm]="activeCaption() === cap"
                [class.bg-light-surface-container-low/75]="activeCaption() !== cap"
                [class.border-light-outline-variant/40]="activeCaption() !== cap"
              >
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-1 font-mono text-mono-sm tabular-nums">
                    <input
                      type="number"
                      step="0.1"
                      [ngModel]="cap.start"
                      (ngModelChange)="updateTime($index, 'start', $event)"
                      class="w-16 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant/60 px-1.5 py-0.5 text-light-primary"
                    />
                    <span class="text-light-on-surface-variant">→</span>
                    <input
                      type="number"
                      step="0.1"
                      [ngModel]="cap.end"
                      (ngModelChange)="updateTime($index, 'end', $event)"
                      class="w-16 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant/60 px-1.5 py-0.5 text-light-on-surface"
                    />
                  </div>

                  <div class="flex items-center gap-1">
                    <button
                      type="button"
                      (click)="seekTo(cap.start)"
                      class="px-2 py-0.5 rounded-full bg-accent-sky text-light-primary font-label text-label-sm hover:opacity-80 cursor-pointer"
                    >
                      Jump
                    </button>
                    <button
                      type="button"
                      (click)="splitCaption($index)"
                      class="px-2 py-0.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant/60 text-light-on-surface font-label text-label-sm hover:bg-light-surface-container cursor-pointer"
                    >
                      Split
                    </button>
                    @if ($index < captions().length - 1) {
                      <button
                        type="button"
                        (click)="mergeWithNext($index)"
                        class="px-2 py-0.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant/60 text-light-on-surface font-label text-label-sm hover:bg-light-surface-container cursor-pointer"
                      >
                        Merge
                      </button>
                    }
                  </div>
                </div>

                <textarea
                  rows="2"
                  [ngModel]="cap.text"
                  (ngModelChange)="updateText($index, $event)"
                  class="w-full rounded-md bg-light-surface-container-lowest/90 border border-light-outline-variant/50 focus:border-light-primary focus:outline-none p-2 font-body text-body-md text-light-on-surface resize-none"
                ></textarea>
              </div>
            }
          </div>
        </aside>

        <!-- Center Pane: Video Canvas Stage -->
        <section class="lg:col-span-4 rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 shadow-lg p-gutter-md flex flex-col items-center justify-between gap-gutter-md max-h-[600px]">
          <div class="w-full flex items-center justify-between">
            <span class="font-label text-label-md text-light-on-surface-variant">Live Preview</span>
            <span class="font-mono text-mono-sm text-light-primary tabular-nums">{{ style().preset }}</span>
          </div>

          <!-- Video Preview Frame -->
          <div class="relative rounded-xl overflow-hidden bg-black shadow-xl flex items-center justify-center w-full flex-1 max-h-[450px]">
            @if (project()?.video_url) {
              <video
                #videoEl
                [src]="project()!.video_url"
                controls
                (timeupdate)="onTimeUpdate()"
                (seeked)="onTimeUpdate()"
                class="w-full h-full max-h-[450px] object-contain"
              ></video>
            }

            <!-- Live Caption Overlay -->
            @if (activeCaption(); as cap) {
              <div
                class="pointer-events-none absolute left-3 right-3 flex justify-center px-2"
                [class.bottom-12]="style().placement === 'bottom'"
                [class.top-1/2]="style().placement === 'center'"
                [class.-translate-y-1/2]="style().placement === 'center'"
                [class.top-6]="style().placement === 'top'"
              >
                <div
                  class="text-center leading-snug rounded-lg px-3 py-1.5 max-w-[92%]"
                  [class.animate-cap-fade]="style().preset === 'cinematic'"
                  [style.font-family]="style().fontFamily"
                  [style.font-size.px]="style().fontSize"
                  [style.text-transform]="style().uppercase ? 'uppercase' : 'none'"
                  [style.background-color]="style().showBackground ? hexToRgba(style().bgColor, style().bgOpacity) : 'transparent'"
                  [style.-webkit-text-stroke]="style().strokeWidth + 'px ' + style().strokeColor"
                  style="font-weight: 800; text-shadow: 0 2px 8px rgba(0,0,0,0.8);"
                >
                  @if (cap.words.length) {
                    <span class="inline-flex flex-wrap justify-center gap-x-2">
                      @for (w of cap.words; track $index) {
                        @if (style().preset === 'bold_kinetic') {
                          @if (currentTime() >= w.start) {
                            <span
                              class="inline-block animate-cap-kinetic"
                              [style.color]="isWordActive(w) ? style().highlightColor : style().textColor"
                            >
                              {{ w.text }}
                            </span>
                          }
                        } @else if (style().preset === 'karaoke') {
                          <span
                            class="inline-block transition-transform duration-100"
                            [style.color]="isWordActive(w) ? style().highlightColor : style().textColor"
                            [style.transform]="isWordActive(w) ? 'scale(1.12)' : 'scale(1)'"
                          >
                            {{ w.text }}
                          </span>
                        } @else if (style().preset === 'pop') {
                          <span
                            class="inline-block"
                            [class.animate-cap-pop]="isWordActive(w)"
                            [style.color]="isWordActive(w) ? style().highlightColor : style().textColor"
                          >
                            {{ w.text }}
                          </span>
                        } @else {
                          <span [style.color]="style().textColor">{{ w.text }}</span>
                        }
                      }
                    </span>
                  } @else {
                    <span [style.color]="style().textColor">{{ cap.text }}</span>
                  }
                </div>
              </div>
            }
          </div>

          <!-- Transport Bar -->
          <div class="w-full flex items-center justify-between gap-gutter-sm rounded-full bg-light-surface-container-low/90 border border-light-outline-variant/50 px-gutter-md py-2">
            <div class="flex items-center gap-gutter-sm">
              <button
                type="button"
                (click)="togglePlay()"
                aria-label="Play or pause"
                class="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-primary text-light-on-primary shadow-sm hover:bg-light-primary-container cursor-pointer"
              >
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">
                  {{ isPlaying() ? 'pause' : 'play_arrow' }}
                </span>
              </button>
              <span class="font-mono text-mono-md text-light-on-surface tabular-nums">
                {{ currentTime().toFixed(2) }}s / {{ (project()?.duration || 0).toFixed(2) }}s
              </span>
            </div>
            <span class="rounded-full bg-light-surface-container-lowest border border-light-outline-variant/60 px-2.5 py-0.5 font-mono text-mono-sm text-light-on-surface tabular-nums">
              1.0×
            </span>
          </div>
        </section>

        <!-- Right Pane: Style & Export Inspector -->
        <aside class="lg:col-span-4 rounded-xl bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-light-surface-container-lowest/90 shadow-lg p-gutter-md flex flex-col gap-gutter-md max-h-[600px]">
          <div class="grid grid-cols-2 gap-1 p-1 rounded-full bg-light-surface-container-low border border-light-outline-variant/50">
            <button
              type="button"
              (click)="inspectorTab.set('style')"
              class="rounded-full py-1.5 font-label text-label-md transition-colors cursor-pointer"
              [class.bg-light-surface-container-lowest]="inspectorTab() === 'style'"
              [class.text-light-primary]="inspectorTab() === 'style'"
              [class.shadow-sm]="inspectorTab() === 'style'"
              [class.text-light-on-surface-variant]="inspectorTab() !== 'style'"
            >
              Style & Presets
            </button>
            <button
              type="button"
              (click)="inspectorTab.set('export')"
              class="rounded-full py-1.5 font-label text-label-md transition-colors cursor-pointer"
              [class.bg-light-surface-container-lowest]="inspectorTab() === 'export'"
              [class.text-light-primary]="inspectorTab() === 'export'"
              [class.shadow-sm]="inspectorTab() === 'export'"
              [class.text-light-on-surface-variant]="inspectorTab() !== 'export'"
            >
              Export
            </button>
          </div>

          <!-- STYLE TAB -->
          @if (inspectorTab() === 'style') {
            <div class="flex-1 overflow-y-auto flex flex-col gap-gutter-md pr-1">
              <div class="flex flex-col gap-gutter-xs">
                <span class="font-label text-label-md text-light-on-surface">Caption Presets</span>
                <div class="grid grid-cols-2 gap-gutter-sm">
                  @for (p of presetList; track p.id) {
                    <button
                      type="button"
                      (click)="applyPreset(p.id)"
                      class="rounded-lg p-gutter-sm text-left flex flex-col gap-0.5 transition-colors cursor-pointer"
                      [class.bg-light-surface-container-lowest]="style().preset === p.id"
                      [class.border-2]="style().preset === p.id"
                      [class.border-light-primary]="style().preset === p.id"
                      [class.bg-light-surface-container-low]="style().preset !== p.id"
                      [class.border]="style().preset !== p.id"
                      [class.border-light-outline-variant/50]="style().preset !== p.id"
                    >
                      <span
                        class="font-label text-label-md"
                        [class.text-light-primary]="style().preset === p.id"
                        [class.text-light-on-surface]="style().preset !== p.id"
                      >
                        {{ p.label }}
                      </span>
                      <span class="font-body text-body-sm text-light-on-surface-variant">{{ p.desc }}</span>
                    </button>
                  }
                </div>
              </div>

              <!-- Font & Size -->
              <div class="rounded-lg bg-light-surface-container-low/80 border border-light-outline-variant/40 p-gutter-md flex flex-col gap-gutter-sm">
                <div class="flex flex-col gap-1">
                  <label class="font-label text-label-md text-light-on-surface">Font Family</label>
                  <select
                    [ngModel]="style().fontFamily"
                    (ngModelChange)="patchStyle({ fontFamily: $event })"
                    class="w-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant/60 px-2.5 py-1.5 font-body text-body-sm text-light-on-surface"
                  >
                    <option value="Impact, Arial Black, sans-serif">Impact / Bold</option>
                    <option value="Mulish, sans-serif">Mulish / ColorOS</option>
                    <option value="Instrument Sans, sans-serif">Instrument Sans</option>
                    <option value="Arial Black, sans-serif">Arial Black</option>
                    <option value="Georgia, serif">Georgia / Cinematic</option>
                  </select>
                </div>

                <div class="flex flex-col gap-1">
                  <div class="flex items-center justify-between">
                    <label class="font-label text-label-md text-light-on-surface">Font Size</label>
                    <span class="font-mono text-mono-sm text-light-primary tabular-nums">{{ style().fontSize }} px</span>
                  </div>
                  <input
                    type="range"
                    min="18"
                    max="56"
                    [ngModel]="style().fontSize"
                    (ngModelChange)="patchStyle({ fontSize: +$event })"
                    class="w-full accent-light-primary"
                  />
                </div>
              </div>

              <!-- Colors -->
              <div class="grid grid-cols-3 gap-gutter-sm">
                <div class="flex flex-col gap-1">
                  <label class="font-label text-label-sm text-light-on-surface-variant">Text</label>
                  <input
                    type="color"
                    [ngModel]="style().textColor"
                    (ngModelChange)="patchStyle({ textColor: $event })"
                    class="w-full h-9 rounded-md bg-light-surface-container-lowest border border-light-outline-variant/60 cursor-pointer"
                  />
                </div>
                <div class="flex flex-col gap-1">
                  <label class="font-label text-label-sm text-light-on-surface-variant">Highlight</label>
                  <input
                    type="color"
                    [ngModel]="style().highlightColor"
                    (ngModelChange)="patchStyle({ highlightColor: $event })"
                    class="w-full h-9 rounded-md bg-light-surface-container-lowest border border-light-outline-variant/60 cursor-pointer"
                  />
                </div>
                <div class="flex flex-col gap-1">
                  <label class="font-label text-label-sm text-light-on-surface-variant">Stroke</label>
                  <input
                    type="color"
                    [ngModel]="style().strokeColor"
                    (ngModelChange)="patchStyle({ strokeColor: $event })"
                    class="w-full h-9 rounded-md bg-light-surface-container-lowest border border-light-outline-variant/60 cursor-pointer"
                  />
                </div>
              </div>

              <!-- Placement & Toggles -->
              <div class="flex flex-col gap-gutter-xs">
                <span class="font-label text-label-md text-light-on-surface">Placement</span>
                <div class="grid grid-cols-3 gap-gutter-xs">
                  @for (pos of ['top', 'center', 'bottom']; track pos) {
                    <button
                      type="button"
                      (click)="patchStyle({ placement: $any(pos) })"
                      class="py-1.5 rounded-full font-label text-label-md capitalize transition-colors cursor-pointer"
                      [class.bg-light-primary]="style().placement === pos"
                      [class.text-light-on-primary]="style().placement === pos"
                      [class.bg-light-surface-container-low]="style().placement !== pos"
                      [class.text-light-on-surface]="style().placement !== pos"
                    >
                      {{ pos }}
                    </button>
                  }
                </div>
              </div>

              <div class="flex items-center justify-between rounded-lg bg-light-surface-container-low/80 border border-light-outline-variant/40 p-gutter-md">
                <label class="flex items-center gap-2 font-label text-label-md text-light-on-surface cursor-pointer">
                  <input
                    type="checkbox"
                    [ngModel]="style().showBackground"
                    (ngModelChange)="patchStyle({ showBackground: $event })"
                    class="accent-light-primary"
                  />
                  Background pill
                </label>

                <label class="flex items-center gap-2 font-label text-label-md text-light-on-surface cursor-pointer">
                  <input
                    type="checkbox"
                    [ngModel]="style().uppercase"
                    (ngModelChange)="patchStyle({ uppercase: $event })"
                    class="accent-light-primary"
                  />
                  ALL CAPS
                </label>
              </div>
            </div>
          }

          <!-- EXPORT TAB -->
          @if (inspectorTab() === 'export') {
            <div class="flex-1 overflow-y-auto flex flex-col gap-gutter-md pr-1">
              <!-- Subtitle Files -->
              <div class="rounded-lg bg-light-surface-container-low/80 border border-light-outline-variant/40 p-gutter-md flex flex-col gap-gutter-sm">
                <span class="font-label text-label-md text-light-on-surface">
                  Subtitle Files (DaVinci Resolve / YouTube)
                </span>
                <div class="grid grid-cols-2 gap-gutter-sm">
                  <button
                    type="button"
                    [disabled]="!captions().length || isExportingSub()"
                    (click)="downloadSubtitle('srt')"
                    class="py-2 rounded-full bg-light-surface-container-lowest border border-light-outline-variant/70 hover:bg-light-surface-container font-label text-label-md text-light-on-surface disabled:opacity-50 cursor-pointer"
                  >
                    Download .SRT
                  </button>
                  <button
                    type="button"
                    [disabled]="!captions().length || isExportingSub()"
                    (click)="downloadSubtitle('vtt')"
                    class="py-2 rounded-full bg-light-surface-container-lowest border border-light-outline-variant/70 hover:bg-light-surface-container font-label text-label-md text-light-on-surface disabled:opacity-50 cursor-pointer"
                  >
                    Download .VTT
                  </button>
                </div>
              </div>

              <!-- Resolution -->
              <div class="flex flex-col gap-gutter-xs">
                <span class="font-label text-label-md text-light-on-surface">Video Resolution</span>
                <div class="grid grid-cols-2 gap-gutter-xs">
                  @for (res of ['720p', '1080p', '1440p', '4k']; track res) {
                    <button
                      type="button"
                      (click)="exportResolution.set($any(res))"
                      class="py-2 rounded-full font-label text-label-md uppercase transition-colors cursor-pointer"
                      [class.bg-light-primary]="exportResolution() === res"
                      [class.text-light-on-primary]="exportResolution() === res"
                      [class.bg-light-surface-container-low]="exportResolution() !== res"
                      [class.text-light-on-surface]="exportResolution() !== res"
                    >
                      {{ res }}
                    </button>
                  }
                </div>
              </div>

              <!-- Aspect Ratio -->
              <div class="flex flex-col gap-gutter-xs">
                <span class="font-label text-label-md text-light-on-surface">Aspect Ratio</span>
                <div class="grid grid-cols-2 gap-gutter-xs">
                  @for (ar of ['original', '9:16', '16:9', '1:1']; track ar) {
                    <button
                      type="button"
                      (click)="exportAspectRatio.set($any(ar))"
                      class="py-2 rounded-full font-label text-label-md capitalize transition-colors cursor-pointer"
                      [class.bg-light-primary]="exportAspectRatio() === ar"
                      [class.text-light-on-primary]="exportAspectRatio() === ar"
                      [class.bg-light-surface-container-low]="exportAspectRatio() !== ar"
                      [class.text-light-on-surface]="exportAspectRatio() !== ar"
                    >
                      {{ ar }}
                    </button>
                  }
                </div>
              </div>

              @if (!isRendering()) {
                <button
                  type="button"
                  (click)="startExport()"
                  class="w-full py-3 rounded-full bg-light-primary text-light-on-primary font-label text-label-lg shadow-md hover:bg-light-primary-container transition-colors cursor-pointer"
                >
                  Render & Export MP4
                </button>
              } @else {
                <button
                  type="button"
                  (click)="cancelExport()"
                  class="w-full py-3 rounded-full bg-light-error text-light-on-error font-label text-label-lg shadow-md cursor-pointer"
                >
                  Cancel Rendering
                </button>
              }

              @if (renderJob(); as job) {
                <div class="rounded-lg bg-light-surface-container-low/90 border border-light-outline-variant/40 p-gutter-md flex flex-col gap-gutter-xs">
                  <div class="flex justify-between font-label text-label-sm text-light-on-surface">
                    <span>{{ job.message }}</span>
                    <span class="font-mono tabular-nums">{{ job.progress.toFixed(0) }}%</span>
                  </div>
                  <div class="w-full h-2.5 bg-light-surface-container-high rounded-full overflow-hidden">
                    <div
                      class="h-full transition-all duration-300 rounded-full"
                      [class.bg-accent-teal]="job.status === 'completed'"
                      [class.bg-light-primary]="job.status === 'processing' || job.status === 'queued'"
                      [class.bg-light-error]="job.status === 'failed' || job.status === 'cancelled'"
                      [style.width.%]="job.progress"
                    ></div>
                  </div>

                  @if (job.status === 'completed') {
                    <a
                      [href]="getDownloadUrl()"
                      download
                      class="mt-2 block w-full text-center py-2.5 rounded-full bg-accent-teal text-white font-label text-label-md shadow-sm hover:opacity-95"
                    >
                      Download Finished Video (.mp4)
                    </a>
                  }
                </div>
              }
            </div>
          }
        </aside>
      </div>

      <!-- Bottom Glass Timeline Dock -->
      <section class="rounded-xl bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-light-surface-container-lowest/90 shadow-lg p-gutter-md flex flex-col gap-gutter-sm">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-gutter-md">
            <span class="font-label text-label-md text-light-on-surface">Timeline</span>
            <span class="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              Playhead: {{ currentTime().toFixed(2) }}s
            </span>
          </div>
          <span class="font-label text-label-sm text-light-primary">Click any block to jump</span>
        </div>

        <div class="rounded-lg bg-light-surface-container-low/90 border border-light-outline-variant/40 p-2 flex items-center gap-gutter-xs overflow-x-auto">
          @for (cap of captions(); track $index) {
            <button
              type="button"
              (click)="seekTo(cap.start)"
              class="shrink-0 max-w-[200px] rounded-md px-3 py-1.5 font-label text-label-sm truncate transition-colors cursor-pointer"
              [class.bg-light-primary]="activeCaption() === cap"
              [class.text-light-on-primary]="activeCaption() === cap"
              [class.bg-light-surface-container-lowest]="activeCaption() !== cap"
              [class.border]="activeCaption() !== cap"
              [class.border-light-outline-variant/60]="activeCaption() !== cap"
              [class.text-light-on-surface]="activeCaption() !== cap"
            >
              {{ cap.text }}
            </button>
          }
        </div>
      </section>
    </div>
  `,
})
export class EditorComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly videoService = inject(VideoService);
  private readonly captionService = inject(CaptionService);
  private readonly exportService = inject(ExportService);

  @ViewChild('videoEl') videoEl?: ElementRef<HTMLVideoElement>;

  projectId = '';
  project = signal<Project | null>(null);
  captions = signal<CaptionSegment[]>([]);
  currentTime = signal(0);
  isPlaying = signal(false);
  inspectorTab = signal<'style' | 'export'>('style');
  style = signal<CaptionStyle>({ ...PRESET_DEFAULTS.bold_kinetic });
  isSaving = signal(false);
  saveStatus = signal<string | null>(null);

  exportResolution = signal<ExportResolution>('1080p');
  exportAspectRatio = signal<ExportAspectRatio>('original');
  isRendering = signal(false);
  isExportingSub = signal(false);
  renderJob = signal<JobStatus | null>(null);

  readonly presetList: { id: AnimationPreset; label: string; desc: string }[] = [
    { id: 'bold_kinetic', label: 'Bold Kinetic', desc: 'Word-by-word pop-in' },
    { id: 'karaoke', label: 'Karaoke', desc: 'Highlight spoken words' },
    { id: 'cinematic', label: 'Cinematic', desc: 'Elegant fade-in/out' },
    { id: 'pop', label: 'Pop', desc: 'Scale & bounce effect' },
  ];

  activeCaption = computed(() => {
    const t = this.currentTime();
    return this.captions().find((c) => t >= c.start && t <= c.end) ?? null;
  });

  ngOnInit(): void {
    this.projectId = this.route.snapshot.paramMap.get('id') || '';
    if (!this.projectId) return;

    this.videoService.getProject(this.projectId).subscribe({
      next: (proj) => this.project.set(proj),
    });
    this.captionService.getCaptions(this.projectId).subscribe({
      next: (caps) => this.captions.set(caps),
    });
  }

  onTimeUpdate(): void {
    const el = this.videoEl?.nativeElement;
    if (el) {
      this.currentTime.set(el.currentTime);
      this.isPlaying.set(!el.paused);
    }
  }

  togglePlay(): void {
    const el = this.videoEl?.nativeElement;
    if (!el) return;
    if (el.paused) {
      el.play();
      this.isPlaying.set(true);
    } else {
      el.pause();
      this.isPlaying.set(false);
    }
  }

  seekTo(seconds: number): void {
    const el = this.videoEl?.nativeElement;
    if (el) {
      el.currentTime = seconds;
      this.currentTime.set(seconds);
    }
  }

  isWordActive(word: { start: number; end: number }): boolean {
    const t = this.currentTime();
    return t >= word.start && t <= word.end;
  }

  applyPreset(preset: AnimationPreset): void {
    this.style.set({ ...PRESET_DEFAULTS[preset] });
  }

  patchStyle(partial: Partial<CaptionStyle>): void {
    this.style.update((s) => ({ ...s, ...partial }));
  }

  updateText(index: number, newText: string): void {
    this.captions.update((list) => {
      const updated = [...list];
      const cap = { ...updated[index], text: newText };
      const tokens = newText.trim().split(/\s+/).filter(Boolean);
      const duration = Math.max(0.1, cap.end - cap.start);
      const step = tokens.length ? duration / tokens.length : duration;

      cap.words = tokens.map((word, i) => ({
        text: word,
        start: Number((cap.start + i * step).toFixed(3)),
        end: Number((cap.start + (i + 1) * step).toFixed(3)),
      }));
      updated[index] = cap;
      return updated;
    });
  }

  updateTime(index: number, field: 'start' | 'end', value: number): void {
    this.captions.update((list) => {
      const updated = [...list];
      updated[index] = { ...updated[index], [field]: Number(value) };
      return updated;
    });
  }

  splitCaption(index: number): void {
    this.captions.update((list) => {
      const cap = list[index];
      const words = cap.words.length
        ? cap.words
        : cap.text.split(/\s+/).map((t) => ({ text: t, start: cap.start, end: cap.end }));
      if (words.length < 2) return list;

      const mid = Math.ceil(words.length / 2);
      const firstWords = words.slice(0, mid);
      const secondWords = words.slice(mid);

      const first: CaptionSegment = {
        text: firstWords.map((w) => w.text).join(' '),
        start: firstWords[0].start,
        end: firstWords[firstWords.length - 1].end,
        words: firstWords,
      };
      const second: CaptionSegment = {
        text: secondWords.map((w) => w.text).join(' '),
        start: secondWords[0].start,
        end: secondWords[secondWords.length - 1].end,
        words: secondWords,
      };

      const next = [...list];
      next.splice(index, 1, first, second);
      return next;
    });
  }

  mergeWithNext(index: number): void {
    this.captions.update((list) => {
      if (index >= list.length - 1) return list;
      const a = list[index];
      const b = list[index + 1];
      const merged: CaptionSegment = {
        text: `${a.text} ${b.text}`.trim(),
        start: a.start,
        end: b.end,
        words: [...a.words, ...b.words],
      };
      const next = [...list];
      next.splice(index, 2, merged);
      return next;
    });
  }

  saveCaptions(): void {
    this.isSaving.set(true);
    this.saveStatus.set(null);
    this.captionService.updateCaptions(this.projectId, this.captions()).subscribe({
      next: (saved) => {
        this.captions.set(saved);
        this.isSaving.set(false);
        this.saveStatus.set('Saved');
        setTimeout(() => this.saveStatus.set(null), 2500);
      },
      error: () => {
        this.isSaving.set(false);
        this.saveStatus.set('Save failed');
      },
    });
  }

  downloadSubtitle(format: SubtitleFormat): void {
    if (!this.projectId) return;
    this.isExportingSub.set(true);

    this.captionService.updateCaptions(this.projectId, this.captions()).subscribe({
      next: () => {
        const link = document.createElement('a');
        link.href = this.exportService.getSubtitleUrl(this.projectId, format);
        link.download = '';
        document.body.appendChild(link);
        link.click();
        link.remove();
        this.isExportingSub.set(false);
      },
      error: () => this.isExportingSub.set(false),
    });
  }

  startExport(): void {
    if (!this.projectId) return;
    this.isRendering.set(true);
    this.renderJob.set(null);

    this.captionService.updateCaptions(this.projectId, this.captions()).subscribe({
      next: () => {
        this.exportService
          .startRender(
            this.projectId,
            this.exportResolution(),
            this.exportAspectRatio(),
            this.style()
          )
          .subscribe({
            next: (job) => {
              this.renderJob.set(job);
              this.exportService.pollRender(job.id).subscribe({
                next: (status) => {
                  this.renderJob.set(status);
                  if (
                    status.status === 'completed' ||
                    status.status === 'failed' ||
                    status.status === 'cancelled'
                  ) {
                    this.isRendering.set(false);
                  }
                },
                error: () => this.isRendering.set(false),
              });
            },
            error: () => this.isRendering.set(false),
          });
      },
      error: () => this.isRendering.set(false),
    });
  }

  cancelExport(): void {
    const job = this.renderJob();
    if (!job) return;
    this.exportService.cancelRender(job.id).subscribe({
      next: () => this.isRendering.set(false),
    });
  }

  getDownloadUrl(): string {
    const job = this.renderJob();
    return job ? this.exportService.getDownloadUrl(job.id) : '#';
  }

  hexToRgba(hex: string, alpha: number): string {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.substring(0, 2), 16) || 0;
    const g = parseInt(clean.substring(2, 4), 16) || 0;
    const b = parseInt(clean.substring(4, 6), 16) || 0;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
}