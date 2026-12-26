import { Component, inject, signal } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { VideoService } from '../../core/services/video.service';
import { CaptionService } from '../../core/services/caption.service';
import { Project } from '../../core/models/project.model';
import { CaptionSegment, JobStatus } from '../../core/models/caption.model';

const ALLOWED_EXTENSIONS = ['.mp4', '.mov', '.mkv', '.webm'];
const MAX_SIZE_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB

@Component({
  selector: 'app-upload',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="max-w-4xl w-full mx-auto px-4 sm:px-page-margin py-gutter-xl flex flex-col gap-gutter-lg">
      <!-- Glass Card -->
      <div class="rounded-2xl bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-light-surface-container-lowest/90 shadow-2xl p-6 sm:p-gutter-xl flex flex-col gap-gutter-lg">
        <div class="flex flex-wrap items-start justify-between gap-gutter-md">
          <div class="flex flex-col gap-gutter-xs">
            <h1 class="font-headline text-headline-lg text-light-on-surface">
              Drop your video to generate captions
            </h1>
            <p class="font-body text-body-md text-light-on-surface-variant">
              Local processing only. Supports MP4, MOV, MKV, and WebM up to 2 GB with zero watermarks.
            </p>
          </div>
          <div class="inline-flex items-center gap-gutter-xs rounded-full bg-light-surface-container-low px-gutter-md py-1.5 border border-light-outline-variant/40">
            <span class="material-symbols-outlined text-label-lg text-accent-teal" aria-hidden="true">lock_open</span>
            <span class="font-label text-label-md text-light-on-surface">100% Local · Raw SRT Included</span>
          </div>
        </div>

        @if (errorMessage()) {
          <div class="p-gutter-md rounded-lg bg-light-error-container border border-light-error/30 text-light-on-error-container font-body text-body-md">
            {{ errorMessage() }}
          </div>
        }

        @if (!project()) {
          <!-- Drag & Drop Zone -->
          <div
            class="rounded-xl border-2 border-dashed p-8 sm:p-gutter-xl flex flex-col items-center justify-center text-center gap-gutter-md transition-colors duration-state-change cursor-pointer"
            [class.border-light-primary]="isDragging()"
            [class.bg-accent-sky/40]="isDragging()"
            [class.border-light-primary/45]="!isDragging()"
            [class.bg-light-surface-container-low/70]="!isDragging()"
            [class.hover:border-light-primary]="!isDragging()"
            (dragover)="onDragOver($event)"
            (dragleave)="onDragLeave($event)"
            (drop)="onDrop($event)"
            (click)="fileInput.click()"
          >
            <input
              #fileInput
              type="file"
              accept=".mp4,.mov,.mkv,.webm,video/*"
              class="hidden"
              (change)="onFileSelected($event)"
            />

            @if (isUploading()) {
              <div class="w-full max-w-md flex flex-col gap-gutter-sm py-4">
                <div class="flex items-center justify-between font-label text-label-md text-light-on-surface">
                  <span>Uploading & analyzing video...</span>
                  <span class="font-mono text-mono-md text-light-primary tabular-nums">{{ uploadProgress() }}%</span>
                </div>
                <div class="w-full h-2.5 bg-light-surface-container-high rounded-full overflow-hidden">
                  <div
                    class="h-full bg-light-primary transition-all duration-150 rounded-full"
                    [style.width.%]="uploadProgress()"
                  ></div>
                </div>
              </div>
            } @else {
              <span class="inline-flex items-center justify-center w-14 h-14 rounded-full bg-accent-sky text-light-primary shadow-sm">
                <span class="material-symbols-outlined text-headline-md" aria-hidden="true">cloud_upload</span>
              </span>
              <div class="flex flex-col gap-gutter-xs">
                <span class="font-title text-title-lg text-light-on-surface">Drag and drop video file here</span>
                <span class="font-body text-body-sm text-light-on-surface-variant">MP4, MOV, MKV, WebM · Up to 2 GB · Stays on your machine</span>
              </div>
              <button
                type="button"
                class="inline-flex items-center justify-center gap-gutter-sm rounded-full bg-light-surface-container-lowest/90 backdrop-blur-xl border border-light-outline-variant/70 text-light-on-surface px-gutter-lg py-2.5 font-label text-label-lg shadow-sm hover:bg-light-surface-container-low transition-colors duration-state-change"
              >
                <span>Browse Computer</span>
              </button>
            }
          </div>
        } @else {
          <!-- Video Preview + Metadata -->
          <div class="grid grid-cols-1 md:grid-cols-12 gap-gutter-lg items-stretch">
            <div class="md:col-span-7 rounded-xl overflow-hidden bg-light-inverse-surface shadow-lg flex items-center justify-center">
              <video
                [src]="project()!.video_url"
                controls
                class="w-full max-h-[380px] object-contain"
              ></video>
            </div>

            <div class="md:col-span-5 rounded-xl bg-light-surface-container-low/80 border border-light-outline-variant/40 p-gutter-md flex flex-col justify-between gap-gutter-md">
              <div class="flex flex-col gap-gutter-md">
                <div>
                  <span class="font-label text-label-sm uppercase text-light-on-surface-variant">Source File</span>
                  <p class="font-title text-title-md text-light-on-surface break-all mt-0.5">
                    {{ project()!.original_filename }}
                  </p>
                </div>

                <div class="grid grid-cols-2 gap-gutter-sm">
                  <div class="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant/40 p-2.5">
                    <span class="font-label text-label-sm text-light-on-surface-variant">Duration</span>
                    <p class="font-mono text-mono-md text-light-on-surface tabular-nums mt-0.5">
                      {{ formatDuration(project()!.duration) }}
                    </p>
                  </div>
                  <div class="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant/40 p-2.5">
                    <span class="font-label text-label-sm text-light-on-surface-variant">Resolution</span>
                    <p class="font-mono text-mono-md text-light-on-surface tabular-nums mt-0.5">
                      {{ project()!.width }}×{{ project()!.height }}
                    </p>
                  </div>
                  <div class="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant/40 p-2.5">
                    <span class="font-label text-label-sm text-light-on-surface-variant">Aspect</span>
                    <p class="font-mono text-mono-md text-light-on-surface tabular-nums mt-0.5">
                      {{ project()!.aspect_ratio }}
                    </p>
                  </div>
                  <div class="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant/40 p-2.5">
                    <span class="font-label text-label-sm text-light-on-surface-variant">Size</span>
                    <p class="font-mono text-mono-md text-light-on-surface tabular-nums mt-0.5">
                      {{ formatSize(project()!.file_size) }}
                    </p>
                  </div>
                </div>
              </div>

              <div class="flex items-center gap-gutter-sm">
                <input
                  #replaceInput
                  type="file"
                  accept=".mp4,.mov,.mkv,.webm,video/*"
                  class="hidden"
                  (change)="onFileSelected($event, true)"
                />
                <button
                  type="button"
                  (click)="replaceInput.click()"
                  class="flex-1 py-2 px-3 rounded-full bg-light-surface-container-lowest border border-light-outline-variant/70 hover:bg-light-surface-container text-light-on-surface font-label text-label-md transition-colors duration-state-change"
                >
                  Replace
                </button>
                <button
                  type="button"
                  (click)="removeVideo()"
                  class="flex-1 py-2 px-3 rounded-full bg-light-error-container/70 hover:bg-light-error-container text-light-on-error-container font-label text-label-md transition-colors duration-state-change"
                >
                  Remove
                </button>
              </div>
            </div>
          </div>

          <!-- Configuration & Generate Bar -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg pt-gutter-sm border-t border-light-outline-variant/40">
            <div class="flex flex-col gap-gutter-xs">
              <label class="font-label text-label-md text-light-on-surface">Spoken Language</label>
              <select
                [ngModel]="selectedLanguage()"
                (ngModelChange)="selectedLanguage.set($event)"
                class="rounded-full bg-light-surface-container-lowest border border-light-outline-variant/70 px-gutter-md py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-light-primary"
              >
                <option value="">Auto-detect language</option>
                <option value="en">English</option>
                <option value="hi">Hindi</option>
                <option value="bn">Bengali</option>
                <option value="mr">Marathi</option>
              </select>
            </div>

            <div class="flex flex-col gap-gutter-xs">
              <label class="font-label text-label-md text-light-on-surface">Whisper Model (Local CPU)</label>
              <select
                [ngModel]="selectedModel()"
                (ngModelChange)="selectedModel.set($event)"
                class="rounded-full bg-light-surface-container-lowest border border-light-outline-variant/70 px-gutter-md py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-light-primary"
              >
                <option value="base">Base (Fastest on CPU)</option>
                <option value="small">Small (Balanced accuracy)</option>
                <option value="medium">Medium (Slower, highest accuracy)</option>
              </select>
            </div>
          </div>

          <!-- Transcription Progress -->
          @if (isTranscribing() && transcriptionJob()) {
            <div class="rounded-xl bg-light-surface-container-low/90 border border-light-outline-variant/40 p-gutter-md flex flex-col gap-gutter-xs">
              <div class="flex justify-between font-label text-label-md text-light-on-surface">
                <span>{{ transcriptionJob()!.message }}</span>
                <span class="font-mono text-mono-md text-light-primary tabular-nums">
                  {{ transcriptionJob()!.progress }}%
                </span>
              </div>
              <div class="w-full h-2.5 bg-light-surface-container-high rounded-full overflow-hidden">
                <div
                  class="h-full bg-light-primary transition-all duration-300 rounded-full"
                  [style.width.%]="transcriptionJob()!.progress"
                ></div>
              </div>
            </div>
          }

          <!-- Action Footer -->
          <div class="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-md border-t border-light-outline-variant/40">
            <span class="font-body text-body-sm text-light-on-surface-variant">
              Runs locally with Faster-Whisper word-level timestamps.
            </span>

            <div class="flex items-center gap-gutter-sm">
              <button
                type="button"
                [disabled]="isTranscribing()"
                (click)="startTranscription()"
                class="inline-flex items-center justify-center gap-gutter-xs rounded-full bg-light-primary text-light-on-primary px-gutter-xl py-3 font-label text-label-lg shadow-lg hover:bg-light-primary-container disabled:opacity-50 transition-colors duration-state-change cursor-pointer"
              >
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">auto_awesome</span>
                <span>{{ captions().length ? 'Regenerate Captions' : 'Generate Captions' }}</span>
              </button>

              @if (captions().length) {
                <a
                  [routerLink]="['/editor', project()!.id]"
                  class="inline-flex items-center justify-center gap-gutter-xs rounded-full bg-accent-teal text-white px-gutter-xl py-3 font-label text-label-lg shadow-lg hover:opacity-95 transition-opacity"
                >
                  <span>Open Studio</span>
                  <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_forward</span>
                </a>
              }
            </div>
          </div>

          <!-- Quick Transcript Preview -->
          @if (captions().length) {
            <div class="flex flex-col gap-gutter-sm max-h-64 overflow-y-auto pr-1">
              @for (cap of captions(); track cap.id ?? $index) {
                <div class="rounded-lg bg-light-surface-container-low/80 border border-light-outline-variant/40 px-gutter-md py-2.5 flex items-start justify-between gap-gutter-md">
                  <p class="font-body text-body-md text-light-on-surface">{{ cap.text }}</p>
                  <span class="font-mono text-mono-sm text-light-on-surface-variant tabular-nums shrink-0">
                    {{ cap.start.toFixed(2) }}s – {{ cap.end.toFixed(2) }}s
                  </span>
                </div>
              }
            </div>
          }
        }
      </div>
    </div>
  `,
})
export class UploadComponent {
  private readonly videoService = inject(VideoService);
  private readonly captionService = inject(CaptionService);

  project = signal<Project | null>(null);
  isDragging = signal(false);
  isUploading = signal(false);
  uploadProgress = signal(0);
  errorMessage = signal<string | null>(null);

  selectedLanguage = signal<string>('');
  selectedModel = signal<string>('base');
  isTranscribing = signal(false);
  transcriptionJob = signal<JobStatus | null>(null);
  captions = signal<CaptionSegment[]>([]);

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(true);
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      this.handleFile(file, false);
    }
  }

  onFileSelected(event: Event, isReplace = false): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      this.handleFile(file, isReplace);
    }
    input.value = '';
  }

  private handleFile(file: File, isReplace: boolean): void {
    this.errorMessage.set(null);

    const ext = '.' + file.name.split('.').pop()?.toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      this.errorMessage.set(
        `Unsupported format "${ext}". Please upload an MP4, MOV, MKV, or WebM video.`
      );
      return;
    }

    if (file.size > MAX_SIZE_BYTES) {
      this.errorMessage.set('File is too large. Maximum local limit is 2 GB.');
      return;
    }

    const existingId = isReplace ? this.project()?.id : undefined;
    this.isUploading.set(true);
    this.uploadProgress.set(0);

    this.videoService.uploadVideo(file, existingId).subscribe({
      next: (event) => {
        if (event.type === HttpEventType.UploadProgress && event.total) {
          this.uploadProgress.set(Math.round((100 * event.loaded) / event.total));
        } else if (event.type === HttpEventType.Response && event.body) {
          this.project.set(event.body);
          this.captions.set([]);
          this.transcriptionJob.set(null);
          this.isUploading.set(false);
        }
      },
      error: (err) => {
        this.isUploading.set(false);
        this.errorMessage.set(err?.error?.detail || 'Upload failed. Check backend logs.');
      },
    });
  }

  removeVideo(): void {
    const current = this.project();
    if (!current) return;

    this.videoService.deleteProject(current.id).subscribe({
      next: () => {
        this.project.set(null);
        this.captions.set([]);
        this.transcriptionJob.set(null);
      },
      error: () => this.errorMessage.set('Could not delete project.'),
    });
  }

  startTranscription(): void {
    const current = this.project();
    if (!current) return;

    this.errorMessage.set(null);
    this.isTranscribing.set(true);
    this.captions.set([]);

    const lang = this.selectedLanguage() || null;
    this.captionService
      .startTranscription(current.id, lang, this.selectedModel(), 6)
      .subscribe({
        next: (job) => {
          this.transcriptionJob.set(job);
          this.captionService.pollJob(job.id).subscribe({
            next: (status) => {
              this.transcriptionJob.set(status);
              if (status.status === 'completed') {
                this.isTranscribing.set(false);
                this.loadCaptions(current.id);
              } else if (status.status === 'failed') {
                this.isTranscribing.set(false);
                this.errorMessage.set(status.message || 'Transcription failed.');
              }
            },
            error: () => {
              this.isTranscribing.set(false);
              this.errorMessage.set('Lost connection while checking transcription status.');
            },
          });
        },
        error: (err) => {
          this.isTranscribing.set(false);
          this.errorMessage.set(err?.error?.detail || 'Could not start transcription.');
        },
      });
  }

  private loadCaptions(projectId: string): void {
    this.captionService.getCaptions(projectId).subscribe({
      next: (caps) => this.captions.set(caps),
    });
  }

  formatDuration(seconds: number | null): string {
    if (!seconds) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  formatSize(bytes: number | null): string {
    if (!bytes) return '0 MB';
    const mb = bytes / (1024 * 1024);
    return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
  }
}