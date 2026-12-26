import { CaptionStage } from './caption-stage';
import { FontLibrary } from './font-library';
import { measure } from './caption-layout';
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
import { AnimationPreset, CaptionStyle, PRESET_DEFAULTS } from '../../core/models/style.model';

@Component({
  selector: 'app-editor',
  standalone: true,
  imports: [FormsModule, RouterLink, CaptionStage],
  template: `
    <div class="min-h-screen flex flex-col gap-gutter-md p-gutter-md">
      <!-- Studio Contextual Top Bar -->
      <header
        class="flex flex-wrap items-center justify-between gap-gutter-md rounded-full bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-light-surface-container-lowest/90 shadow-lg px-gutter-lg py-2.5"
      >
        <div class="flex items-center gap-gutter-md">
          <a
            routerLink="/projects"
            aria-label="Back to projects"
            class="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low border border-light-outline-variant/60 text-light-on-surface hover:bg-light-surface-container transition-colors duration-state-change"
          >
            <span class="material-symbols-outlined text-title-md" aria-hidden="true"
              >arrow_back</span
            >
          </a>
          <div class="flex flex-col">
            <h1 class="font-title text-title-md text-light-on-surface">
              {{ project()?.name || 'Caption Studio' }}
            </h1>
            <span class="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {{ captions().length }} captions · {{ project()?.width }}×{{ project()?.height }} ({{
                project()?.aspect_ratio
              }})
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
            <span class="material-symbols-outlined text-label-lg" aria-hidden="true"
              >subtitles</span
            >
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
        <aside
          class="lg:col-span-4 rounded-xl bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-light-surface-container-lowest/90 shadow-lg p-gutter-md flex flex-col gap-gutter-md max-h-[600px]"
        >
          <div class="flex items-center justify-between gap-gutter-sm">
            <h2 class="font-title text-title-md text-light-on-surface">Caption Segments</h2>
            <span
              class="rounded-full bg-light-surface-container-low px-2.5 py-0.5 font-mono text-mono-sm text-light-primary tabular-nums"
            >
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
                  [id]="'caption-' + $index"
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
        <section
          class="lg:col-span-4 rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 shadow-lg p-gutter-md flex flex-col items-center justify-between gap-gutter-md max-h-[600px]"
        >
          <div class="w-full flex items-center justify-between">
            <span class="font-label text-label-md text-light-on-surface-variant">Live Preview</span>
            <span class="font-mono text-mono-sm text-light-primary tabular-nums">{{
              style().preset
            }}</span>
          </div>

          <nc-stage
            #stage
            [design]="style()"
            [caption]="activeCaption()"
            [time]="currentTime()"
            [ratio]="ratio()"
            [guides]="guides()"
            (position)="patchStyle($event)"
            (edit)="focusCaption()"
          >
            @if (project()?.video_url) {
              <video
                #videoEl
                [src]="project()!.video_url"
                class="w-full h-full object-cover"
                (click)="togglePlay()"
                (timeupdate)="onTimeUpdate()"
                (seeked)="onTimeUpdate()"
                (play)="tick()"
                (pause)="onTimeUpdate()"
                (ended)="onTimeUpdate()"
                playsinline
              ></video>
            }
          </nc-stage>
          <div class="flex items-center gap-2 w-full text-xs text-light-primary">
            <button
              type="button"
              class="rounded-full bg-accent-sky px-3 py-1 whitespace-nowrap"
              (click)="guides.set(!guides())"
            >
              {{ guides() ? 'Hide' : 'Show' }} safe zone
            </button>
            <input
              aria-label="Seek"
              class="min-w-0 flex-1 accent-light-primary"
              type="range"
              min="0"
              step="0.01"
              [max]="project()?.duration || 1"
              [ngModel]="currentTime()"
              (ngModelChange)="seekTo(+$event)"
            />
            <span>{{ exportAspectRatio() }}</span>
          </div>

          <!-- Transport Bar -->
          <div
            class="w-full flex items-center justify-between gap-gutter-sm rounded-full bg-light-surface-container-low/90 border border-light-outline-variant/50 px-gutter-md py-2"
          >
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
            <input
              aria-label="Preview volume"
              type="range"
              min="0"
              max="1"
              step="0.01"
              value="1"
              (input)="volume($event)"
              class="w-14 accent-light-primary"
            />
            <button
              aria-label="Fullscreen"
              class="material-symbols-outlined text-light-primary"
              (click)="stage.fullscreen()"
            >
              fullscreen
            </button>
          </div>
        </section>

        <!-- Right Pane: Style & Export Inspector -->
        <aside
          class="lg:col-span-4 rounded-xl bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-light-surface-container-lowest/90 shadow-lg p-gutter-md flex flex-col gap-gutter-md max-h-[600px]"
        >
          <div
            class="grid grid-cols-2 gap-1 p-1 rounded-full bg-light-surface-container-low border border-light-outline-variant/50"
          >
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
                      <span class="font-body text-body-sm text-light-on-surface-variant">{{
                        p.desc
                      }}</span>
                    </button>
                  }
                </div>
              </div>

              <!-- Font & Size -->
              <div
                class="rounded-lg bg-light-surface-container-low/80 border border-light-outline-variant/40 p-gutter-md flex flex-col gap-gutter-sm"
              >
                <div class="flex flex-col gap-1">
                  <label class="font-label text-label-md text-light-on-surface">Font Family</label>
                  <select
                    class="w-full rounded-xl border p-2 bg-white"
                    [disabled]="busy()"
                    [ngModel]="style().fontId || style().fontFamily"
                    (ngModelChange)="choose($event)"
                  >
                    @for (font of systemFonts; track font) {
                      <option [value]="font">{{ font.split(',')[0] }}</option>
                    }
                    @for (font of fonts.faces(); track font.id) {
                      <option [value]="font.id">{{ font.name }} · Local</option>
                    }
                  </select>
                  <input
                    type="file"
                    hidden
                    #fontInput
                    accept=".ttf,.otf"
                    (change)="upload(fontInput)"
                  />
                  <div class="flex gap-2 text-xs mt-2">
                    <button
                      type="button"
                      class="rounded-full bg-accent-sky text-light-primary px-3 py-2"
                      [disabled]="busy()"
                      (click)="fontInput.click()"
                    >
                      {{ busy() ? 'Loading…' : '+ Upload TTF / OTF' }}
                    </button>
                    @if (style().fontId) {
                      <button
                        type="button"
                        class="text-red-700"
                        [disabled]="busy() || isRendering()"
                        (click)="removeFont()"
                      >
                        Delete font
                      </button>
                    }
                  </div>
                  @if (notice()) {
                    <p role="alert" class="text-sm text-red-700">{{ notice() }}</p>
                  }
                </div>

                <div class="flex flex-col gap-1">
                  <div class="flex items-center justify-between">
                    <label class="font-label text-label-md text-light-on-surface">Font Size</label>
                    <span class="font-mono text-mono-sm text-light-primary tabular-nums"
                      >{{ style().fontSize }} px</span
                    >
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
                  <label class="font-label text-label-sm text-light-on-surface-variant"
                    >Highlight</label
                  >
                  <input
                    type="color"
                    [ngModel]="style().highlightColor"
                    (ngModelChange)="patchStyle({ highlightColor: $event })"
                    class="w-full h-9 rounded-md bg-light-surface-container-lowest border border-light-outline-variant/60 cursor-pointer"
                  />
                </div>
                <div class="flex flex-col gap-1">
                  <label class="font-label text-label-sm text-light-on-surface-variant"
                    >Stroke</label
                  >
                  <input
                    type="color"
                    [ngModel]="style().strokeColor"
                    (ngModelChange)="patchStyle({ strokeColor: $event })"
                    class="w-full h-9 rounded-md bg-light-surface-container-lowest border border-light-outline-variant/60 cursor-pointer"
                  />
                </div>
              </div>

              <section class="rounded-2xl bg-light-surface-container-low/80 p-3 grid gap-3 text-sm">
                <div class="flex items-center justify-between">
                  <strong>Canvas &amp; finish</strong>
                  <button class="text-light-primary text-xs" (click)="place('bottom')">
                    Reset position
                  </button>
                </div>
                @for (r of sliders; track r.key) {
                  <label class="grid gap-1">
                    <span class="flex justify-between"
                      >{{ r.label }}
                      <span class="font-mono text-light-primary"
                        >{{ value(r.key) }}{{ r.percent ? '%' : '' }}</span
                      >
                    </span>
                    <input
                      class="accent-light-primary w-full"
                      type="range"
                      [min]="r.min"
                      [max]="r.max"
                      [step]="r.step"
                      [ngModel]="value(r.key)"
                      (ngModelChange)="adjust(r.key, +$event)"
                    />
                  </label>
                }
                <div class="flex justify-between">
                  <label
                    >Pill
                    <input
                      type="color"
                      [ngModel]="style().bgColor"
                      (ngModelChange)="patchStyle({ bgColor: $event })"
                  /></label>
                  <label
                    >Shadow
                    <input
                      type="color"
                      [ngModel]="style().shadowColor"
                      (ngModelChange)="patchStyle({ shadowColor: $event })"
                  /></label>
                </div>
                <small
                  >Applies to all captions. Alt disables snapping. Long captions fit
                  automatically.</small
                >
              </section>
              <div class="flex flex-col gap-gutter-xs">
                <span class="font-label text-label-md text-light-on-surface">Placement</span>
                <div class="grid grid-cols-3 gap-gutter-xs">
                  @for (pos of ['top', 'center', 'bottom']; track pos) {
                    <button
                      type="button"
                      (click)="place(pos)"
                      class="py-1.5 rounded-full font-label text-label-md capitalize transition-colors cursor-pointer"
                      [class.bg-light-primary]="selectedPlacement() === pos"
                      [class.text-light-on-primary]="selectedPlacement() === pos"
                      [class.bg-light-surface-container-low]="selectedPlacement() !== pos"
                      [class.text-light-on-surface]="selectedPlacement() !== pos"
                    >
                      {{ pos }}
                    </button>
                  }
                </div>
              </div>

              <div
                class="flex items-center justify-between rounded-lg bg-light-surface-container-low/80 border border-light-outline-variant/40 p-gutter-md"
              >
                <label
                  class="flex items-center gap-2 font-label text-label-md text-light-on-surface cursor-pointer"
                >
                  <input
                    type="checkbox"
                    [ngModel]="style().showBackground"
                    (ngModelChange)="patchStyle({ showBackground: $event })"
                    class="accent-light-primary"
                  />
                  Background pill
                </label>

                <label
                  class="flex items-center gap-2 font-label text-label-md text-light-on-surface cursor-pointer"
                >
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
              <div
                class="rounded-lg bg-light-surface-container-low/80 border border-light-outline-variant/40 p-gutter-md flex flex-col gap-gutter-sm"
              >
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
                      (click)="setAspect($any(ar))"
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

              @if (exportError()) {
                <p role="alert" class="text-red-700 text-sm">{{ exportError() }}</p>
              }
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
                <div
                  class="rounded-lg bg-light-surface-container-low/90 border border-light-outline-variant/40 p-gutter-md flex flex-col gap-gutter-xs"
                >
                  <div class="flex justify-between font-label text-label-sm text-light-on-surface">
                    <span>{{ job.message }}</span>
                    <span class="font-mono tabular-nums">{{ job.progress.toFixed(0) }}%</span>
                  </div>
                  <div
                    class="w-full h-2.5 bg-light-surface-container-high rounded-full overflow-hidden"
                  >
                    <div
                      class="h-full transition-all duration-300 rounded-full"
                      [class.bg-accent-teal]="job.status === 'completed'"
                      [class.bg-light-primary]="
                        job.status === 'processing' || job.status === 'queued'
                      "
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
      <section
        class="rounded-xl bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-light-surface-container-lowest/90 shadow-lg p-gutter-md flex flex-col gap-gutter-sm"
      >
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-gutter-md">
            <span class="font-label text-label-md text-light-on-surface">Timeline</span>
            <span class="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              Playhead: {{ currentTime().toFixed(2) }}s
            </span>
          </div>
          <span class="font-label text-label-sm text-light-primary">Click any block to jump</span>
        </div>

        <div
          class="rounded-lg bg-light-surface-container-low/90 border border-light-outline-variant/40 p-2 flex items-center gap-gutter-xs overflow-x-auto"
        >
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
    return this.captions().find((c) => t >= c.start && t < c.end) ?? null;
  });

  ngOnInit(): void {
    this.projectId = this.route.snapshot.paramMap.get('id') || '';
    if (!this.projectId) return;

    void this.restore();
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

  volume(e: Event) {
    const el = this.videoEl?.nativeElement;
    if (el) el.volume = (e.target as HTMLInputElement).valueAsNumber;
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
  guides = signal(true);
  ratio = computed(() => {
    const ar = this.exportAspectRatio();
    if (ar === 'original')
      return (this.project()?.width || 1920) / (this.project()?.height || 1080);
    return ar === '9:16' ? 9 / 16 : ar === '16:9' ? 16 / 9 : 1;
  });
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
  private get storageKey() {
    return 'newcaps:phase8:' + this.projectId;
  }
  setAspect(ar: ExportAspectRatio) {
    this.exportAspectRatio.set(ar);
    try {
      localStorage.setItem(this.storageKey + ':aspect', ar);
    } catch {
      this.notice.set('Cannot save aspect ratio in this browser.');
    }
  }
  private async restore() {
    this.busy.set(true);
    try {
      const aspect = localStorage.getItem(this.storageKey + ':aspect');
      if (aspect === '9:16' || aspect === '16:9' || aspect === 'original' || aspect === '1:1')
        this.exportAspectRatio.set(aspect);
      await this.fonts.refresh();
      const saved = localStorage.getItem(this.storageKey);
      if (saved) {
        const s: CaptionStyle = JSON.parse(saved);
        if (s.fontId) {
          try {
            s.fontFamily = await this.fonts.use(s.fontId);
          } catch {
            s.fontId = null;
            s.fontFamily = this.systemFonts[1];
            this.notice.set('Missing font. Using Arial.');
          }
        }
        this.style.set(s);
      }
    } catch (e) {
      this.notice.set(String(e));
    } finally {
      this.busy.set(false);
    }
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
  focusCaption() {
    this.videoEl?.nativeElement.pause();
    const c = this.activeCaption();
    if (c) document.getElementById('caption-' + this.captions().indexOf(c))?.focus();
  }
  private raf = 0;
  tick() {
    cancelAnimationFrame(this.raf);
    this.onTimeUpdate();
    if (this.isPlaying()) this.raf = requestAnimationFrame(() => this.tick());
  }
  ngOnDestroy() {
    cancelAnimationFrame(this.raf);
  }
  applyPreset(preset: AnimationPreset): void {
    this.patchStyle({ ...PRESET_DEFAULTS[preset] });
  }
  patchStyle(partial: Partial<CaptionStyle>): void {
    this.style.update((s) => ({ ...s, ...partial }));
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.style()));
    } catch {
      this.notice.set('Browser storage unavailable. Style changes are temporary.');
    }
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

  exportError = signal('');
  startExport(): void {
    this.exportError.set('');
    if (!this.projectId || this.isRendering() || this.busy()) return;
    const caps = this.captions();
    const style = this.style();
    const ratio = this.ratio();
    const resolution = this.exportResolution();
    const aspect = this.exportAspectRatio();
    this.isRendering.set(true);
    this.renderJob.set(null);

    this.captionService.updateCaptions(this.projectId, caps).subscribe({
      next: () => {
        this.exportService
          .startRender(this.projectId, resolution, aspect, {
            ...style,
            layouts: caps.map((c) => measure(c, style, ratio)),
          })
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
                error: (e) => {
                  this.exportError.set(
                    e.error?.detail?.[0]?.msg || e.message || 'Export request failed',
                  );
                  this.isRendering.set(false);
                },
              });
            },
            error: (e) => {
              this.exportError.set(
                e.error?.detail?.[0]?.msg || e.message || 'Export request failed',
              );
              this.isRendering.set(false);
            },
          });
      },
      error: (e) => {
        this.exportError.set(e.error?.detail?.[0]?.msg || e.message || 'Export request failed');
        this.isRendering.set(false);
      },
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
