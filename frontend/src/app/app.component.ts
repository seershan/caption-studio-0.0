import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { NcLogoComponent } from './core/components/nc-logo.component';
import { initLiquidMotion } from './core/liquid-motion';

type StageAnim = '' | 'stage-forward' | 'stage-back' | 'stage-zoom-in' | 'stage-zoom-out';

interface LiquidThumb {
  x: number;
  w: number;
  ready: boolean;
  flowing: boolean;
}

const EMPTY_THUMB: LiquidThumb = { x: 0, w: 0, ready: false, flowing: false };

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NcLogoComponent],
  template: `
    <!-- Drifting luminous liquid backdrop so Clear Glass visibly refracts light everywhere -->
    <div class="nc-ambient-backdrop" aria-hidden="true">
      <span class="nc-orb nc-orb-1"></span>
      <span class="nc-orb nc-orb-2"></span>
      <span class="nc-orb nc-orb-3"></span>
    </div>

    <div class="app-shell" [class.is-studio]="isEditor()">
      @if (!isEditor()) {
        <div class="library-chrome-edge" aria-hidden="true"></div>
        <header class="library-bar lg-clear-bar">
          <a routerLink="/projects" class="brand-link" aria-label="NewCaps Home">
            <nc-logo [size]="32" />
            <span class="brand-wordmark">
              <strong>NewCaps</strong>
              <span class="brand-tag">Pro</span>
            </span>
          </a>

          <nav #navPills class="nav-pills" aria-label="Primary">
            <span
              class="liquid-thumb"
              aria-hidden="true"
              [class.ready]="navThumb().ready"
              [class.is-flowing]="navThumb().flowing"
              [style.--tx.px]="navThumb().x"
              [style.--tw.px]="navThumb().w"
            ></span>
            <a routerLink="/projects" routerLinkActive="selected">
              <span class="material-symbols-outlined">video_library</span>
              <span>Library</span>
            </a>
            <a
              routerLink="/"
              routerLinkActive="selected"
              [routerLinkActiveOptions]="{ exact: true }"
            >
              <span class="material-symbols-outlined">add_circle</span>
              <span>Import</span>
            </a>
          </nav>

          <span class="spacer"></span>

          <div class="local-pill" title="100% local processing — media never leaves your PC">
            <span class="pulse-dot"></span>
            <small>Local Engine</small>
          </div>
        </header>
      }

      <div
        class="route-stage"
        [class.is-studio]="isEditor()"
        [class.stage-forward]="stageAnim() === 'stage-forward'"
        [class.stage-back]="stageAnim() === 'stage-back'"
        [class.stage-zoom-in]="stageAnim() === 'stage-zoom-in'"
        [class.stage-zoom-out]="stageAnim() === 'stage-zoom-out'"
        (animationend)="onStageAnimEnd($event)"
      >
        <router-outlet />
      </div>

      @if (!isEditor()) {
        <footer class="nc-footer">
          <div class="nc-footer-inner lg-clear-bar">
            <div class="nc-footer-brand">
              <nc-logo [size]="28" />
              <div class="nc-footer-copy">
                <strong>NewCaps Studio</strong>
                <span>100% local AI captions, multi-track NLE &amp; 4K FFmpeg rendering.</span>
              </div>
            </div>

            <div class="nc-footer-pills">
              <span class="nc-spec-chip">
                <span class="material-symbols-outlined">offline_bolt</span>
                Offline-First
              </span>
              <span class="nc-spec-chip">
                <span class="material-symbols-outlined">hd</span>
                4K · No Watermark
              </span>
              <span class="nc-spec-chip">
                <span class="material-symbols-outlined">subtitles</span>
                ASS / SRT / VTT
              </span>
            </div>

            <nav class="nc-footer-links" aria-label="Footer">
              <a routerLink="/projects">Library</a>
              <a routerLink="/">Import Video</a>
              <span class="nc-footer-ver">© {{ year }} NewCaps</span>
            </nav>
          </div>
        </footer>
      }
    </div>
  `,
})
export class App implements AfterViewInit, OnDestroy {
  router = inject(Router);
  readonly year = new Date().getFullYear();

  @ViewChild('navPills') navPillsRef?: ElementRef<HTMLElement>;

  currentUrl = signal<string>(this.router.url);
  isEditor = computed(() => this.currentUrl().startsWith('/editor'));
  stageAnim = signal<StageAnim>('');
  navThumb = signal<LiquidThumb>({ ...EMPTY_THUMB });

  private navSub?: Subscription;
  private stopLiquidMotion?: () => void;
  private resizeHandler = () => this.measureNavThumb(false);
  private navFlowTimer: number | null = null;
  private stageTimer: number | null = null;
  private prevUrl = this.router.url;

  constructor() {
    this.navSub = this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        const nextUrl = e.urlAfterRedirects || e.url;
        const prevUrl = this.prevUrl;
        this.prevUrl = nextUrl;
        this.currentUrl.set(nextUrl);

        if (prevUrl !== nextUrl) {
          this.triggerPageTransition(prevUrl, nextUrl);
        }

        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const returnedFromEditor =
              prevUrl.startsWith('/editor') && !nextUrl.startsWith('/editor');
            this.measureNavThumb(!returnedFromEditor);
          });
        });
      });
  }

  ngAfterViewInit(): void {
    this.stopLiquidMotion = initLiquidMotion();
    window.addEventListener('resize', this.resizeHandler, { passive: true });
    requestAnimationFrame(() => this.measureNavThumb(false));
  }

  ngOnDestroy(): void {
    this.navSub?.unsubscribe();
    this.stopLiquidMotion?.();
    window.removeEventListener('resize', this.resizeHandler);
    if (this.navFlowTimer) window.clearTimeout(this.navFlowTimer);
    if (this.stageTimer) window.clearTimeout(this.stageTimer);
  }

  onStageAnimEnd(ev: AnimationEvent): void {
    if (ev.target === ev.currentTarget) {
      this.stageAnim.set('');
      if (this.stageTimer) {
        window.clearTimeout(this.stageTimer);
        this.stageTimer = null;
      }
    }
  }

  private triggerPageTransition(fromUrl: string, toUrl: string): void {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let anim: StageAnim = 'stage-forward';
    if (!fromUrl.startsWith('/editor') && toUrl.startsWith('/editor')) {
      anim = 'stage-zoom-in';
    } else if (fromUrl.startsWith('/editor') && !toUrl.startsWith('/editor')) {
      anim = 'stage-zoom-out';
    } else if (toUrl.startsWith('/projects')) {
      anim = 'stage-back';
    } else {
      anim = 'stage-forward';
    }

    this.stageAnim.set('');
    if (this.stageTimer) window.clearTimeout(this.stageTimer);

    requestAnimationFrame(() => {
      this.stageAnim.set(anim);
      this.stageTimer = window.setTimeout(() => {
        this.stageAnim.set('');
        this.stageTimer = null;
      }, 520);
    });
  }

  private measureNavThumb(allowFlow: boolean): void {
    const container = this.navPillsRef?.nativeElement;
    if (!container) {
      this.navThumb.set({ ...EMPTY_THUMB });
      return;
    }
    const active = container.querySelector<HTMLElement>('a.selected');
    if (!active || active.offsetWidth === 0) return;

    const prev = this.navThumb();
    const x = active.offsetLeft;
    const w = active.offsetWidth;
    const moved = prev.ready && (Math.abs(prev.x - x) > 1.5 || Math.abs(prev.w - w) > 1.5);

    if (!prev.ready) {
      this.navThumb.set({ x, w, ready: false, flowing: false });
      requestAnimationFrame(() => {
        this.navThumb.update((t) => ({ ...t, ready: true }));
      });
      return;
    }

    this.navThumb.set({ x, w, ready: true, flowing: allowFlow && moved });
    if (allowFlow && moved) {
      if (this.navFlowTimer) window.clearTimeout(this.navFlowTimer);
      this.navFlowTimer = window.setTimeout(() => {
        this.navThumb.update((t) => ({ ...t, flowing: false }));
        this.navFlowTimer = null;
      }, 320);
    }
  }
}