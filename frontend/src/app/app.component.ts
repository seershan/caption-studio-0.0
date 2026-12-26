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
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { NcLogoComponent } from './core/components/nc-logo.component';
import { initLiquidMotion } from './core/liquid-motion';
import { AuthService } from './core/services/auth.service';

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
  imports: [RouterOutlet, RouterLink, RouterLinkActive, FormsModule, NcLogoComponent],
  template: `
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

          @if (auth.user(); as u) {
            <button
              type="button"
              class="nc-account-pill"
              (click)="openAccountModal()"
              [title]="u.email"
            >
              @if (u.avatar_url) {
                <img class="nc-avatar" [src]="u.avatar_url" [alt]="u.name" referrerpolicy="no-referrer" />
              } @else {
                <span class="nc-avatar nc-avatar-init">{{ auth.initials() }}</span>
              }
              <span class="nc-account-name">{{ u.name }}</span>
            </button>
          } @else if (!isAuthPage()) {
            <div class="nc-auth-actions">
              <a routerLink="/auth" [queryParams]="{ mode: 'login' }" class="nc-login-pill">
                Log In
              </a>
              <a routerLink="/auth" [queryParams]="{ mode: 'signup' }" class="nc-signin-pill">
                Sign Up
              </a>
            </div>
          }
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

      @if (!isEditor() && !isAuthPage()) {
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
              @if (!auth.isAuthenticated()) {
                <a routerLink="/auth" [queryParams]="{ mode: 'login' }">Log In</a>
                <a routerLink="/auth" [queryParams]="{ mode: 'signup' }">Sign Up</a>
              }
              <span class="nc-footer-ver">© {{ year }} NewCaps</span>
            </nav>
          </div>
        </footer>
      }

      <!-- Clear Liquid Glass Account & Security Modal -->
      @if (auth.accountModalOpen() && auth.user(); as u) {
        <div class="scrim" (click)="auth.accountModalOpen.set(false)">
          <section class="nc-acct-modal" (click)="$event.stopPropagation()">
            <div class="nc-sc-head">
              <div class="nc-acct-hero">
                @if (u.avatar_url) {
                  <img class="nc-avatar nc-avatar-lg" [src]="u.avatar_url" [alt]="u.name" referrerpolicy="no-referrer" />
                } @else {
                  <span class="nc-avatar nc-avatar-init nc-avatar-lg">{{ auth.initials() }}</span>
                }
                <div>
                  <h3>{{ u.name }}</h3>
                  <small>{{ u.email }}</small>
                  <div class="nc-acct-badges">
                    @if (u.google_linked) {
                      <span>Google Linked</span>
                    }
                    @if (u.has_password) {
                      <span>Password Protected</span>
                    }
                  </div>
                </div>
              </div>
              <button
                type="button"
                class="nc-sc-close"
                (click)="auth.accountModalOpen.set(false)"
              >
                ×
              </button>
            </div>

            @if (auth.unclaimedProjects() > 0) {
              <div class="nc-claim-box">
                <span>
                  {{ auth.unclaimedProjects() }} local guest
                  {{ auth.unclaimedProjects() === 1 ? 'project' : 'projects' }} found on this PC.
                </span>
                <button type="button" class="nc-btn-primary" [disabled]="acctBusy()" (click)="claimLocal()">
                  Move to My Account
                </button>
              </div>
            }

            @if (acctMsg()) {
              <div class="nc-sc-note">{{ acctMsg() }}</div>
            }
            @if (acctErr()) {
              <div class="nc-auth-error">{{ acctErr() }}</div>
            }

            <div class="nc-acct-section">
              <label class="nc-auth-field">
                <span>Display Name</span>
                <div class="nc-inline-row">
                  <input
                    type="text"
                    [ngModel]="profileName()"
                    (ngModelChange)="profileName.set($event)"
                  />
                  <button type="button" class="nc-btn-glass" [disabled]="acctBusy()" (click)="saveProfile()">
                    Save
                  </button>
                </div>
              </label>
            </div>

            <div class="nc-acct-section">
              <div class="nc-sublabel">
                {{ u.has_password ? 'Change Password' : 'Set Local Password' }}
              </div>
              @if (u.has_password) {
                <input
                  type="password"
                  placeholder="Current password"
                  [ngModel]="curPw()"
                  (ngModelChange)="curPw.set($event)"
                />
              }
              <input
                type="password"
                placeholder="New password (min 8 characters)"
                [ngModel]="newPw()"
                (ngModelChange)="newPw.set($event)"
              />
              <button
                type="button"
                class="nc-btn-glass"
                [disabled]="acctBusy() || newPw().length < 8"
                (click)="savePassword()"
              >
                Update Password
              </button>
            </div>

            <div class="nc-acct-foot">
              <button type="button" class="nc-btn-danger" [disabled]="acctBusy()" (click)="signOut()">
                Sign Out
              </button>
              <button
                type="button"
                class="nc-btn-primary"
                (click)="auth.accountModalOpen.set(false)"
              >
                Done
              </button>
            </div>
          </section>
        </div>
      }
    </div>
  `,
})
export class App implements AfterViewInit, OnDestroy {
  router = inject(Router);
  auth = inject(AuthService);
  readonly year = new Date().getFullYear();

  @ViewChild('navPills') navPillsRef?: ElementRef<HTMLElement>;

  currentUrl = signal<string>(this.router.url);
  isEditor = computed(() => this.currentUrl().startsWith('/editor'));
  isAuthPage = computed(() => this.currentUrl().startsWith('/auth'));
  stageAnim = signal<StageAnim>('');
  navThumb = signal<LiquidThumb>({ ...EMPTY_THUMB });

  profileName = signal('');
  curPw = signal('');
  newPw = signal('');
  acctBusy = signal(false);
  acctMsg = signal('');
  acctErr = signal('');

  private navSub?: Subscription;
  private stopLiquidMotion?: () => void;
  private resizeHandler = () => this.measureNavThumb(false);
  private navFlowTimer: number | null = null;
  private stageTimer: number | null = null;
  private prevUrl = this.router.url;

  constructor() {
    void this.auth.init();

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

  openAccountModal() {
    this.profileName.set(this.auth.user()?.name || '');
    this.curPw.set('');
    this.newPw.set('');
    this.acctMsg.set('');
    this.acctErr.set('');
    this.auth.accountModalOpen.set(true);
  }

  async saveProfile() {
    this.acctBusy.set(true);
    this.acctMsg.set('');
    this.acctErr.set('');
    try {
      await this.auth.updateProfile(this.profileName());
      this.acctMsg.set('Profile updated.');
    } catch (e) {
      this.acctErr.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.acctBusy.set(false);
    }
  }

  async savePassword() {
    this.acctBusy.set(true);
    this.acctMsg.set('');
    this.acctErr.set('');
    try {
      await this.auth.changePassword(this.newPw(), this.curPw());
      this.curPw.set('');
      this.newPw.set('');
      this.acctMsg.set('Password updated securely.');
    } catch (e) {
      this.acctErr.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.acctBusy.set(false);
    }
  }

  async claimLocal() {
    this.acctBusy.set(true);
    this.acctMsg.set('');
    this.acctErr.set('');
    try {
      const n = await this.auth.claimLocalProjects();
      this.acctMsg.set(`Moved ${n} local project${n === 1 ? '' : 's'} into your account.`);
      if (this.router.url.startsWith('/projects')) {
        void this.router.navigateByUrl('/', { skipLocationChange: true }).then(() => {
          void this.router.navigateByUrl('/projects');
        });
      }
    } catch (e) {
      this.acctErr.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.acctBusy.set(false);
    }
  }

  async signOut() {
    this.acctBusy.set(true);
    try {
      await this.auth.logout();
      await this.router.navigateByUrl('/auth');
    } finally {
      this.acctBusy.set(false);
    }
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
    if (!active || active.offsetWidth === 0) {
      this.navThumb.set({ ...EMPTY_THUMB });
      return;
    }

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