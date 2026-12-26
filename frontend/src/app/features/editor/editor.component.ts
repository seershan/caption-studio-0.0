import { Component, HostListener, ViewChild, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Studio } from './studio';
import { Inspector } from './inspector';
import { BrowserPanel } from './browser';
import { Viewer } from './viewer';
import { Timeline } from './timeline';
import { handle, keys } from './shortcuts';
@Component({
  selector: 'app-editor',
  standalone: true,
  imports: [RouterLink, Inspector, BrowserPanel, Viewer, Timeline],
  providers: [Studio],
  template: ` <div class="studio">
    <header class="bar top">
      <a routerLink="/projects" title="Projects">◧ NewCaps</a>
      <button [class.on]="s.left()" (click)="s.left.set(!s.left())">Browser</button>
      <button (click)="s.history()" title="Undo">↶</button
      ><button (click)="s.history(true)" title="Redo">↷</button>
      @for (t of ['A', 'B', 'T']; track t) {
        <button [class.on]="s.tool() === t" (click)="s.tool.set(t)">{{ t }}</button>
      }
      <button title="Zoom timeline out" (click)="zoom(-1)">−</button
      ><button title="Zoom timeline in" (click)="zoom(1)">+</button> <span class="spacer"></span
      ><strong>{{ s.project()?.name }}</strong
      ><span class="spacer"></span> <button (click)="s.help.set(true)">?</button
      ><button (click)="s.save()">Save · {{ s.status() }}</button>
      <button [class.on]="s.right()" (click)="s.right.set(!s.right())">Inspector</button>
      <button class="primary" (click)="s.right.set(true); s.tab.set('Export')">↑ Share</button>
    </header>
    @if (s.ready()) {
      <div class="work">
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
    @if (s.help()) {
      <div class="scrim" (click)="s.help.set(false)">
        <section>
          <h3>Keyboard shortcuts</h3>
          @for (k of keys; track k[0]) {
            <label
              ><code>{{ k[0] }}</code
              >{{ k[1] }}</label
            >
          }
          <button>Done</button>
        </section>
      </div>
    }
  </div>`,
})
export class EditorComponent {
  s = inject(Studio);
  route = inject(ActivatedRoute);
  keys = keys;
  @ViewChild(Viewer) view!: Viewer;
  @ViewChild(Timeline) timeline?: Timeline;
  zoom(dir: number) {
    const t = this.timeline;
    if (t) t.zoom.set(Math.max(1, Math.min(t.maxZoom(), t.zoom() * 1.5 ** dir)));
  }
  ngOnInit() {
    void this.s.open(this.route.snapshot.paramMap.get('id')!);
  }
  @HostListener('window:keydown', ['$event']) key(e: KeyboardEvent) {
    handle(e, this.s, this.view);
  }
  @HostListener('window:beforeunload', ['$event']) warn(e: BeforeUnloadEvent) {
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
