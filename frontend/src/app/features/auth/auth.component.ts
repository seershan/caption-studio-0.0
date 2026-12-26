import {
  AfterViewInit,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { NcLogoComponent } from '../../core/components/nc-logo.component';
import { AuthService } from '../../core/services/auth.service';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (res: { credential?: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

@Component({
  selector: 'app-auth',
  standalone: true,
  imports: [FormsModule, RouterLink, NcLogoComponent],
  template: `
    <main class="nc-auth-page">
      <section class="nc-auth-card lg-clear-bar">
        <div class="nc-auth-brand">
          <nc-logo [size]="48" />
          <h1>{{ mode() === 'login' ? 'Welcome back' : 'Create your account' }}</h1>
          <p>
            {{
              mode() === 'login'
                ? 'Sign in to access your saved projects, presets, and templates.'
                : 'Keep your caption styles, templates, and projects organized in your own workspace.'
            }}
          </p>
        </div>

        <div class="nc-auth-tabs" role="tablist">
          <span
            class="nc-auth-tab-thumb"
            aria-hidden="true"
            [class.is-signup]="mode() === 'signup'"
          ></span>
          <button
            type="button"
            role="tab"
            [class.on]="mode() === 'login'"
            (click)="switchMode('login')"
          >
            Log In
          </button>
          <button
            type="button"
            role="tab"
            [class.on]="mode() === 'signup'"
            (click)="switchMode('signup')"
          >
            Sign Up
          </button>
        </div>

        @if (auth.googleEnabled()) {
          <div class="nc-google-wrap">
            <div #googleBtn class="nc-google-btn-host"></div>
          </div>
        } @else {
          <div class="nc-google-setup">
            <button type="button" class="nc-google-placeholder" (click)="showGoogleTip.set(!showGoogleTip())">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89z"/>
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.02c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.11A12 12 0 0 0 12 24z"/>
                <path fill="#FBBC05" d="M5.28 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.27V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.11z"/>
                <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.11C6.23 6.88 8.88 4.77 12 4.77z"/>
              </svg>
              <span>Enable Google Sign-In</span>
            </button>
            @if (showGoogleTip()) {
              <div class="nc-google-tip">
                Add <code>GOOGLE_CLIENT_ID=your-id.apps.googleusercontent.com</code> to
                <code>backend/.env</code> (with <code>http://localhost:4200</code> in Authorized JS
                Origins) and restart the backend.
              </div>
            }
          </div>
        }

        <div class="nc-auth-divider">
          <span>or continue with email</span>
        </div>

        @if (error()) {
          <div class="nc-auth-error">{{ error() }}</div>
        }

        <form class="nc-auth-form" (ngSubmit)="submit()">
          @if (mode() === 'signup') {
            <label class="nc-auth-field">
              <span>Full Name</span>
              <input
                type="text"
                name="name"
                autocomplete="name"
                placeholder="Your name"
                [ngModel]="name()"
                (ngModelChange)="name.set($event)"
                required
              />
            </label>
          }

          <label class="nc-auth-field">
            <span>Email</span>
            <input
              type="email"
              name="email"
              autocomplete="email"
              placeholder="you@example.com"
              [ngModel]="email()"
              (ngModelChange)="email.set($event)"
              required
            />
          </label>

          <label class="nc-auth-field">
            <span>Password</span>
            <div class="nc-pw-wrap">
              <input
                [type]="showPw() ? 'text' : 'password'"
                name="password"
                [autocomplete]="mode() === 'login' ? 'current-password' : 'new-password'"
                [placeholder]="mode() === 'login' ? 'Enter your password' : 'At least 8 characters'"
                [ngModel]="password()"
                (ngModelChange)="password.set($event)"
                required
              />
              <button
                type="button"
                class="nc-pw-eye"
                [attr.aria-label]="showPw() ? 'Hide password' : 'Show password'"
                (click)="showPw.set(!showPw())"
              >
                <span class="material-symbols-outlined">
                  {{ showPw() ? 'visibility_off' : 'visibility' }}
                </span>
              </button>
            </div>
          </label>

          @if (mode() === 'signup' && password().length > 0) {
            <div class="nc-pw-meter">
              <div class="nc-pw-bars">
                <i [class.on]="strength() >= 1"></i>
                <i [class.on]="strength() >= 2"></i>
                <i [class.on]="strength() >= 3"></i>
                <i [class.on]="strength() >= 4"></i>
              </div>
              <small>{{ strengthLabel() }}</small>
            </div>
          }

          <button type="submit" class="nc-auth-submit" [disabled]="busy()">
            {{
              busy()
                ? 'Please wait…'
                : mode() === 'login'
                  ? 'Log In'
                  : 'Create Account'
            }}
          </button>
        </form>

        <div class="nc-auth-foot">
          <a routerLink="/projects">Continue in Local Guest Mode →</a>
        </div>
      </section>
    </main>
  `,
})
export class AuthComponent implements AfterViewInit, OnDestroy {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly zone = inject(NgZone);

  @ViewChild('googleBtn') googleBtnRef?: ElementRef<HTMLDivElement>;

  mode = signal<'login' | 'signup'>('login');
  name = signal('');
  email = signal('');
  password = signal('');
  showPw = signal(false);
  showGoogleTip = signal(false);
  busy = signal(false);
  error = signal('');
  private googleRendered = false;
  private qpSub?: Subscription;

  strength = computed(() => {
    const p = this.password();
    let score = 0;
    if (p.length >= 8) score++;
    if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score++;
    if (/\d/.test(p)) score++;
    if (/[^A-Za-z0-9]/.test(p) || p.length >= 12) score++;
    return score;
  });

  strengthLabel = computed(() => {
    const s = this.strength();
    return s <= 1 ? 'Weak' : s === 2 ? 'Fair' : s === 3 ? 'Strong' : 'Very strong';
  });

  constructor() {
    this.qpSub = this.route.queryParamMap.subscribe((params) => {
      const m = params.get('mode');
      if (m === 'signup' || m === 'login') {
        this.mode.set(m);
        this.error.set('');
      }
    });

    effect(() => {
      if (this.auth.initialized() && this.auth.isAuthenticated()) {
        void this.router.navigateByUrl('/projects');
      }
    });

    effect(() => {
      const clientId = this.auth.googleClientId();
      if (clientId && !this.googleRendered) {
        requestAnimationFrame(() => this.mountGoogleButton(clientId));
      }
    });
  }

  ngAfterViewInit(): void {
    const clientId = this.auth.googleClientId();
    if (clientId && !this.googleRendered) {
      this.mountGoogleButton(clientId);
    }
  }

  ngOnDestroy(): void {
    this.qpSub?.unsubscribe();
  }

  switchMode(next: 'login' | 'signup') {
    this.mode.set(next);
    this.error.set('');
  }

  async submit() {
    if (this.busy()) return;
    this.error.set('');
    this.busy.set(true);
    try {
      if (this.mode() === 'signup') {
        await this.auth.signup(this.name(), this.email(), this.password());
      } else {
        await this.auth.login(this.email(), this.password());
      }
      await this.router.navigateByUrl('/projects');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.busy.set(false);
    }
  }

  private mountGoogleButton(clientId: string) {
    const host = this.googleBtnRef?.nativeElement;
    if (!host || this.googleRendered) return;

    const render = () => {
      const gsi = window.google?.accounts?.id;
      if (!gsi || !this.googleBtnRef?.nativeElement) return;
      this.googleRendered = true;
      gsi.initialize({
        client_id: clientId,
        callback: (resp) => {
          this.zone.run(() => {
            if (resp.credential) {
              void this.handleGoogleCredential(resp.credential);
            }
          });
        },
      });
      gsi.renderButton(this.googleBtnRef.nativeElement, {
        theme: 'filled_black',
        size: 'large',
        shape: 'pill',
        text: 'continue_with',
        width: 332,
      });
    };

    if (window.google?.accounts?.id) {
      render();
      return;
    }

    let script = document.querySelector<HTMLScriptElement>('script[data-nc-gsi="1"]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.dataset['ncGsi'] = '1';
      document.head.appendChild(script);
    }
    script.addEventListener('load', render, { once: true });
  }

  private async handleGoogleCredential(credential: string) {
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.loginWithGoogle(credential);
      await this.router.navigateByUrl('/projects');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.busy.set(false);
    }
  }
}