import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { VideoService } from '../../core/services/video.service';
import { ExportService } from '../../core/services/export.service';
import { Project } from '../../core/models/project.model';
import { ProjectTemplate } from '../editor/timeline-model';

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
            All your captioned Reels, Shorts, and YouTube videos — ready for clean 4K or SRT export.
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
              <span class="font-label text-label-md text-light-on-surface-variant">Saved Templates</span>
              <span class="font-headline text-headline-md text-light-on-surface tabular-nums">
                {{ templates().length }} · 4K Free
              </span>
            </div>
            <span class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-accent-sky text-accent-teal">
              <span class="material-symbols-outlined text-title-lg" aria-hidden="true">auto_awesome_mosaic</span>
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

          <button
            type="button"
            (click)="activeFilter.set('templates')"
            class="rounded-full px-gutter-md py-1.5 font-label text-label-md transition-colors duration-state-change cursor-pointer"
            [class.bg-light-primary]="activeFilter() === 'templates'"
            [class.text-light-on-primary]="activeFilter() === 'templates'"
            [class.shadow-sm]="activeFilter() === 'templates'"
            [class.bg-light-surface-container-lowest/80]="activeFilter() !== 'templates'"
            [class.border]="activeFilter() !== 'templates'"
            [class.border-light-outline-variant/60]="activeFilter() !== 'templates'"
            [class.text-light-on-surface]="activeFilter() !== 'templates'"
          >
            Templates ({{ templates().length }})
          </button>
        </div>

        <div class="relative w-full sm:w-72">
          <span class="material-symbols-outlined text-title-md text-light-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true">search</span>
          <input
            type="search"
            [ngModel]="searchQuery()"
            (ngModelChange)="searchQuery.set($event)"
            [placeholder]="activeFilter() === 'templates' ? 'Search templates...' : 'Search projects...'"
            class="w-full rounded-full bg-light-surface-container-lowest/80 backdrop-blur-md border border-light-outline-variant/60 pl-10 pr-4 py-2 font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:ring-light-primary"
          />
        </div>
      </section>

      @if (noticeMessage()) {
        <div class="p-gutter-md rounded-xl bg-light-surface-container-lowest/80 border border-light-outline-variant/60 text-light-primary text-body-md flex items-center justify-between gap-2">
          <span>{{ noticeMessage() }}</span>
          <button type="button" (click)="noticeMessage.set(null)" class="px-2 py-0.5 rounded-full">×</button>
        </div>
      }

      @if (errorMessage()) {
        <div class="p-gutter-md rounded-lg bg-light-error-container border border-light-error/30 text-light-on-error-container text-body-md">
          {{ errorMessage() }}
        </div>
      }

      @if (activeFilter() === 'templates') {
        <!-- Reusable Templates Gallery -->
        @if (!filteredTemplates().length) {
          <div class="rounded-2xl bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-dashed border-light-outline-variant/80 p-12 text-center flex flex-col items-center gap-gutter-sm">
            <span class="material-symbols-outlined text-headline-lg text-light-primary">auto_awesome_mosaic</span>
            <p class="font-title text-title-lg text-light-on-surface">No templates saved yet</p>
            <p class="font-body text-body-sm text-light-on-surface-variant">
              Click the template icon on any project card, or open a project in Studio and click Templates.
            </p>
          </div>
        } @else {
          <section class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg items-stretch">
            @for (tpl of filteredTemplates(); track tpl.id) {
              <article class="h-full rounded-xl bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-light-surface-container-lowest/90 shadow-lg p-gutter-md flex flex-col justify-between gap-gutter-md">
                <div class="flex flex-col gap-gutter-sm">
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <h2 class="font-title text-title-lg text-light-on-surface truncate" [title]="tpl.name">
                        {{ tpl.name }}
                      </h2>
                      <p class="font-body text-body-sm text-light-on-surface-variant mt-1">
                        {{ tpl.description || 'Reusable caption style, color grade & delivery settings.' }}
                      </p>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        (click)="renameTemplate(tpl)"
                        title="Rename template"
                        class="p-1 rounded-full text-light-on-surface-variant hover:text-light-primary transition-colors cursor-pointer"
                      >
                        <span class="material-symbols-outlined text-title-md">edit</span>
                      </button>
                      <button
                        type="button"
                        (click)="deleteTemplate(tpl)"
                        title="Delete template"
                        class="p-1 rounded-full text-light-on-surface-variant hover:text-light-error transition-colors cursor-pointer"
                      >
                        <span class="material-symbols-outlined text-title-md">delete</span>
                      </button>
                    </div>
                  </div>

                  <div class="flex flex-wrap gap-1.5 pt-1">
                    <span class="px-2.5 py-0.5 rounded-full bg-accent-sky font-mono text-mono-sm">{{ tpl.aspect_ratio }}</span>
                    <span class="px-2.5 py-0.5 rounded-full bg-accent-sky font-mono text-mono-sm">{{ tpl.resolution }}</span>
                    <span class="px-2.5 py-0.5 rounded-full bg-accent-sky font-mono text-mono-sm">{{ tpl.fps }} fps</span>
                    <span class="px-2.5 py-0.5 rounded-full bg-accent-sky font-mono text-mono-sm">{{ tpl.config.style?.preset || 'styled' }}</span>
                  </div>
                </div>

                <footer class="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant/40">
                  @if (projects().length) {
                    <select
                      class="flex-1 rounded-full px-3 py-1 text-body-sm"
                      [ngModel]="selectedTargetProject()[tpl.id] || projects()[0].id"
                      (ngModelChange)="setTargetProject(tpl.id, $event)"
                    >
                      @for (p of projects(); track p.id) {
                        <option [value]="p.id">{{ p.name || p.original_filename }}</option>
                      }
                    </select>
                    <button
                      type="button"
                      (click)="launchWithTemplate(tpl.id)"
                      class="rounded-full bg-light-primary text-light-on-primary px-gutter-md py-1.5 font-label text-label-md shrink-0 cursor-pointer"
                    >
                      Apply
                    </button>
                  } @else {
                    <a
                      routerLink="/"
                      class="rounded-full bg-light-primary text-light-on-primary px-gutter-md py-1.5 font-label text-label-md"
                    >
                      Import a Video First
                    </a>
                  }
                </footer>
              </article>
            }
          </section>
        }
      } @else if (isLoading()) {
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
                        (keyup.escape)="editingId.set(null)"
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
                      <h2
                        class="font-title text-title-lg text-light-on-surface truncate cursor-pointer"
                        title="Double-click to rename"
                        (dblclick)="startRename(proj)"
                      >
                        {{ proj.name || proj.original_filename }}
                      </h2>
                      <div class="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          (click)="saveProjectAsTemplate(proj)"
                          title="Save as reusable template"
                          class="p-1 rounded-full text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container-low transition-colors cursor-pointer"
                        >
                          <span class="material-symbols-outlined text-title-md">auto_awesome_mosaic</span>
                        </button>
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
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  readonly exportService = inject(ExportService);

  projects = signal<Project[]>([]);
  templates = signal<ProjectTemplate[]>([]);
  isLoading = signal(true);
  errorMessage = signal<string | null>(null);
  noticeMessage = signal<string | null>(null);
  editingId = signal<string | null>(null);
  editingName = signal('');
  activeFilter = signal<'all' | '9:16' | '16:9' | 'templates'>('all');
  searchQuery = signal('');
  selectedTargetProject = signal<Record<string, string>>({});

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

  filteredTemplates = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    return this.templates().filter(
      (t) =>
        !q ||
        t.name.toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q),
    );
  });

  ngOnInit(): void {
    this.loadProjects();
    void this.loadTemplates();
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

  async loadTemplates(): Promise<void> {
    try {
      const res = await fetch(this.api.baseUrl + '/templates', {
        credentials: 'include',
      });
      if (res.ok) {
        this.templates.set((await res.json()) as ProjectTemplate[]);
      }
    } catch {
      // Non-blocking
    }
  }

  setTargetProject(tplId: string, projectId: string): void {
    this.selectedTargetProject.update((map) => ({ ...map, [tplId]: projectId }));
  }

  launchWithTemplate(tplId: string): void {
    const targetId = this.selectedTargetProject()[tplId] || this.projects()[0]?.id;
    if (!targetId) return;
    void this.router.navigate(['/editor', targetId], { queryParams: { template: tplId } });
  }

  async saveProjectAsTemplate(proj: Project): Promise<void> {
    const name = prompt('Save template name', `${proj.name || 'Project'} Template`);
    if (!name?.trim()) return;
    const description = prompt('Short description (optional)', '') ?? '';
    this.errorMessage.set(null);
    try {
      const res = await fetch(
        `${this.api.baseUrl}/projects/${proj.id}/save-as-template`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: name.trim(), description: description.trim() }),
        },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Could not save template');
      }
      await this.loadTemplates();
      this.noticeMessage.set(`Saved "${name.trim()}" to Templates.`);
    } catch (e) {
      this.errorMessage.set(e instanceof Error ? e.message : String(e));
    }
  }

  async renameTemplate(tpl: ProjectTemplate): Promise<void> {
    const next = prompt('Rename template', tpl.name);
    if (!next?.trim() || next.trim() === tpl.name) return;
    try {
      const res = await fetch(`${this.api.baseUrl}/templates/${tpl.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: next.trim() }),
      });
      if (!res.ok) throw new Error('Could not rename template');
      await this.loadTemplates();
    } catch (e) {
      this.errorMessage.set(e instanceof Error ? e.message : String(e));
    }
  }

  async deleteTemplate(tpl: ProjectTemplate): Promise<void> {
    if (!confirm(`Delete template "${tpl.name}"?`)) return;
    try {
      const res = await fetch(`${this.api.baseUrl}/templates/${tpl.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Could not delete template');
      await this.loadTemplates();
    } catch (e) {
      this.errorMessage.set(e instanceof Error ? e.message : String(e));
    }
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
          list.map((p) => (p.id === projectId ? updated : p)),
        );
        this.editingId.set(null);
      },
      error: () => this.errorMessage.set('Failed to rename project.'),
    });
  }

  deleteProject(projectId: string): void {
    if (!confirm('Delete this project and its video from disk?')) return;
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