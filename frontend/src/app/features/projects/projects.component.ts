import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { VideoService } from '../../core/services/video.service';
import { ExportService } from '../../core/services/export.service';
import { Project } from '../../core/models/project.model';

@Component({
  selector: 'app-projects',
  standalone: true,
  imports: [RouterLink, FormsModule],
  template: `
    <div class="max-w-[1280px] w-full mx-auto px-4 sm:px-page-margin pt-gutter-xl pb-section flex flex-col gap-gutter-xl">
      <!-- Welcome + Metrics Row -->
      <section class="flex flex-col gap-gutter-lg">
        <div class="flex flex-col gap-gutter-xs">
          <h1 class="font-headline text-headline-lg text-light-on-surface">Creator Projects</h1>
          <p class="font-body text-body-md text-light-on-surface-variant">
            All your captioned Reels, Shorts, and YouTube videos—ready for clean 4K or SRT export.
          </p>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
          <div class="rounded-xl bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-light-surface-container-lowest/90 shadow-md p-gutter-lg flex items-center justify-between">
            <div class="flex flex-col gap-gutter-xs">
              <span class="font-label text-label-md text-light-on-surface-variant">Videos Captioned</span>
              <span class="font-headline text-headline-lg text-light-on-surface tabular-nums">
                {{ projects().length }}
              </span>
            </div>
            <span class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-accent-sky text-light-primary">
              <span class="material-symbols-outlined text-title-lg" aria-hidden="true">video_library</span>
            </span>
          </div>

          <div class="rounded-xl bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-light-surface-container-lowest/90 shadow-md p-gutter-lg flex items-center justify-between">
            <div class="flex flex-col gap-gutter-xs">
              <span class="font-label text-label-md text-light-on-surface-variant">Total Footage</span>
              <span class="font-headline text-headline-lg text-light-on-surface tabular-nums">
                {{ formatTotalDuration() }}
              </span>
            </div>
            <span class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-accent-sky text-light-primary">
              <span class="material-symbols-outlined text-title-lg" aria-hidden="true">bolt</span>
            </span>
          </div>

          <div class="rounded-xl bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-light-surface-container-lowest/90 shadow-md p-gutter-lg flex items-center justify-between">
            <div class="flex flex-col gap-gutter-xs">
              <span class="font-label text-label-md text-light-on-surface-variant">Export Freedom</span>
              <span class="font-headline text-headline-md text-light-on-surface">4K · No Watermark</span>
            </div>
            <span class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-accent-sky text-accent-teal">
              <span class="material-symbols-outlined text-title-lg" aria-hidden="true">verified</span>
            </span>
          </div>
        </div>
      </section>

      <!-- Filter & Search Bar -->
      <section class="flex flex-wrap items-center justify-between gap-gutter-md">
        <div class="flex flex-wrap items-center gap-gutter-sm">
          <button
            type="button"
            (click)="activeFilter.set('all')"
            class="rounded-full px-gutter-md py-1.5 font-label text-label-md transition-colors duration-state-change cursor-pointer"
            [class.bg-light-primary]="activeFilter() === 'all'"
            [class.text-light-on-primary]="activeFilter() === 'all'"
            [class.shadow-sm]="activeFilter() === 'all'"
            [class.bg-light-surface-container-lowest/80]="activeFilter() !== 'all'"
            [class.border]="activeFilter() !== 'all'"
            [class.border-light-outline-variant/60]="activeFilter() !== 'all'"
            [class.text-light-on-surface]="activeFilter() !== 'all'"
          >
            All Videos ({{ projects().length }})
          </button>

          <button
            type="button"
            (click)="activeFilter.set('9:16')"
            class="rounded-full px-gutter-md py-1.5 font-label text-label-md transition-colors duration-state-change cursor-pointer"
            [class.bg-light-primary]="activeFilter() === '9:16'"
            [class.text-light-on-primary]="activeFilter() === '9:16'"
            [class.shadow-sm]="activeFilter() === '9:16'"
            [class.bg-light-surface-container-lowest/80]="activeFilter() !== '9:16'"
            [class.border]="activeFilter() !== '9:16'"
            [class.border-light-outline-variant/60]="activeFilter() !== '9:16'"
            [class.text-light-on-surface]="activeFilter() !== '9:16'"
          >
            Reels 9:16
          </button>

          <button
            type="button"
            (click)="activeFilter.set('16:9')"
            class="rounded-full px-gutter-md py-1.5 font-label text-label-md transition-colors duration-state-change cursor-pointer"
            [class.bg-light-primary]="activeFilter() === '16:9'"
            [class.text-light-on-primary]="activeFilter() === '16:9'"
            [class.shadow-sm]="activeFilter() === '16:9'"
            [class.bg-light-surface-container-lowest/80]="activeFilter() !== '16:9'"
            [class.border]="activeFilter() !== '16:9'"
            [class.border-light-outline-variant/60]="activeFilter() !== '16:9'"
            [class.text-light-on-surface]="activeFilter() !== '16:9'"
          >
            YouTube 16:9
          </button>
        </div>

        <div class="relative w-full sm:w-72">
          <span class="material-symbols-outlined text-title-md text-light-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true">search</span>
          <input
            type="search"
            [ngModel]="searchQuery()"
            (ngModelChange)="searchQuery.set($event)"
            placeholder="Search projects..."
            class="w-full rounded-full bg-light-surface-container-lowest/80 backdrop-blur-md border border-light-outline-variant/60 pl-10 pr-4 py-2 font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:ring-light-primary"
          />
        </div>
      </section>

      @if (errorMessage()) {
        <div class="p-gutter-md rounded-lg bg-light-error-container border border-light-error/30 text-light-on-error-container text-body-md">
          {{ errorMessage() }}
        </div>
      }

      @if (isLoading()) {
        <div class="py-16 text-center font-body text-body-md text-light-on-surface-variant">
          Loading local projects...
        </div>
      } @else if (!filteredProjects().length) {
        <div class="rounded-2xl bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-dashed border-light-outline-variant/80 p-12 text-center flex flex-col items-center gap-gutter-sm">
          <span class="material-symbols-outlined text-headline-lg text-light-primary">movie</span>
          <p class="font-title text-title-lg text-light-on-surface">No projects found</p>
          <p class="font-body text-body-sm text-light-on-surface-variant">
            Upload a video to start generating automatic captions.
          </p>
          <a
            routerLink="/"
            class="mt-2 rounded-full bg-light-primary text-light-on-primary px-gutter-lg py-2 font-label text-label-lg shadow-md hover:bg-light-primary-container transition-colors"
          >
            Upload Video
          </a>
        </div>
      } @else {
        <!-- Projects Grid -->
        <section class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg items-stretch">
          @for (proj of filteredProjects(); track proj.id) {
            <article class="h-full rounded-xl bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-light-surface-container-lowest/90 shadow-lg p-gutter-md flex flex-col justify-between gap-gutter-md">
              <div class="flex flex-col gap-gutter-md">
                <div class="relative rounded-lg overflow-hidden aspect-video bg-light-inverse-surface">
                  @if (proj.video_url) {
                    <video
                      [src]="proj.video_url + '#t=0.5'"
                      preload="metadata"
                      muted
                      class="w-full h-full object-cover"
                    ></video>
                  }
                  <span class="absolute top-2.5 left-2.5 rounded-full bg-light-inverse-surface/85 backdrop-blur-md text-light-inverse-on-surface px-2.5 py-0.5 font-label text-label-sm">
                    {{ proj.aspect_ratio || 'Video' }}
                  </span>
                  <span class="absolute bottom-2.5 right-2.5 rounded-md bg-light-inverse-surface/85 backdrop-blur-md text-light-inverse-on-surface px-2 py-0.5 font-mono text-mono-sm tabular-nums">
                    {{ formatDuration(proj.duration) }}
                  </span>
                </div>

                <header class="flex flex-col gap-gutter-xs">
                  @if (editingId() === proj.id) {
                    <div class="flex items-center gap-gutter-xs">
                      <input
                        type="text"
                        [ngModel]="editingName()"
                        (ngModelChange)="editingName.set($event)"
                        (keyup.enter)="saveRename(proj.id)"
                        class="flex-1 rounded-md bg-light-surface-container-lowest border border-light-primary px-2.5 py-1 font-body text-body-md text-light-on-surface focus:outline-none"
                      />
                      <button
                        type="button"
                        (click)="saveRename(proj.id)"
                        class="rounded-full bg-light-primary text-light-on-primary px-3 py-1 font-label text-label-sm"
                      >
                        Save
                      </button>
                    </div>
                  } @else {
                    <div class="flex items-center justify-between gap-2">
                      <h2 class="font-title text-title-lg text-light-on-surface truncate" [title]="proj.name">
                        {{ proj.name || proj.original_filename }}
                      </h2>
                      <div class="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          (click)="startRename(proj)"
                          title="Rename"
                          class="p-1 rounded-full text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container-low transition-colors cursor-pointer"
                        >
                          <span class="material-symbols-outlined text-title-md">edit</span>
                        </button>
                        <button
                          type="button"
                          (click)="deleteProject(proj.id)"
                          title="Delete"
                          class="p-1 rounded-full text-light-on-surface-variant hover:text-light-error hover:bg-light-error-container/50 transition-colors cursor-pointer"
                        >
                          <span class="material-symbols-outlined text-title-md">delete</span>
                        </button>
                      </div>
                    </div>
                  }
                  <p class="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    {{ proj.width }}×{{ proj.height }} · Status: {{ proj.status || 'uploaded' }}
                  </p>
                </header>
              </div>

              <footer class="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant/40">
                <a
                  [href]="exportService.getSubtitleUrl(proj.id, 'srt')"
                  download
                  class="font-label text-label-md text-light-on-surface-variant hover:text-light-primary transition-colors"
                >
                  Download SRT
                </a>
                <a
                  [routerLink]="['/editor', proj.id]"
                  class="rounded-full bg-light-primary text-light-on-primary px-gutter-md py-1.5 font-label text-label-md hover:bg-light-primary-container transition-colors"
                >
                  Open Studio
                </a>
              </footer>
            </article>
          }
        </section>
      }
    </div>
  `,
})
export class ProjectsComponent implements OnInit {
  private readonly videoService = inject(VideoService);
  readonly exportService = inject(ExportService);

  projects = signal<Project[]>([]);
  isLoading = signal(true);
  errorMessage = signal<string | null>(null);
  editingId = signal<string | null>(null);
  editingName = signal('');
  activeFilter = signal<'all' | '9:16' | '16:9'>('all');
  searchQuery = signal('');

  filteredProjects = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const filter = this.activeFilter();
    return this.projects().filter((p) => {
      const matchesSearch =
        !q ||
        (p.name || '').toLowerCase().includes(q) ||
        (p.original_filename || '').toLowerCase().includes(q);
      const matchesFilter = filter === 'all' || p.aspect_ratio === filter;
      return matchesSearch && matchesFilter;
    });
  });

  ngOnInit(): void {
    this.loadProjects();
  }

  loadProjects(): void {
    this.isLoading.set(true);
    this.videoService.listProjects().subscribe({
      next: (list) => {
        this.projects.set(list);
        this.isLoading.set(false);
      },
      error: () => {
        this.errorMessage.set('Could not load projects. Check if backend is running.');
        this.isLoading.set(false);
      },
    });
  }

  startRename(proj: Project): void {
    this.editingId.set(proj.id);
    this.editingName.set(proj.name || proj.original_filename || '');
  }

  saveRename(projectId: string): void {
    const newName = this.editingName().trim();
    if (!newName) return;

    this.videoService.renameProject(projectId, newName).subscribe({
      next: (updated) => {
        this.projects.update((list) =>
          list.map((p) => (p.id === projectId ? updated : p))
        );
        this.editingId.set(null);
      },
      error: () => this.errorMessage.set('Failed to rename project.'),
    });
  }

  deleteProject(projectId: string): void {
    this.videoService.deleteProject(projectId).subscribe({
      next: () => {
        this.projects.update((list) => list.filter((p) => p.id !== projectId));
      },
      error: () => this.errorMessage.set('Failed to delete project.'),
    });
  }

  formatDuration(seconds: number | null): string {
    if (!seconds) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  formatTotalDuration(): string {
    const total = this.projects().reduce((sum, p) => sum + (p.duration || 0), 0);
    const mins = Math.floor(total / 60);
    const secs = Math.floor(total % 60);
    return `${mins}m ${secs}s`;
  }
}