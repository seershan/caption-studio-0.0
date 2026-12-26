import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter } from 'rxjs';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="min-h-screen relative flex flex-col bg-gradient-to-br from-light-background via-accent-sky/50 to-light-surface-container-low overflow-x-hidden">
      <!-- Continuous Cool Particle & Aquamorphic Bokeh Canvas -->
      <canvas
        #bgParticles
        class="pointer-events-none fixed inset-0 w-full h-full z-0"
        aria-hidden="true"
      ></canvas>

      <!-- Floating ColorOS Glass Header (hidden inside full-bleed Studio Editor) -->
      @if (!isEditorRoute()) {
        <header class="sticky top-4 z-40 max-w-[1280px] w-full mx-auto px-4 sm:px-page-margin">
          <nav
            aria-label="Workspace navigation"
            class="flex items-center justify-between gap-gutter-lg rounded-full bg-light-surface-container-lowest/70 backdrop-blur-2xl border border-light-surface-container-lowest/90 shadow-lg px-gutter-lg py-2.5"
          >
            <div class="flex items-center gap-gutter-xl">
              <a routerLink="/projects" class="flex items-center gap-gutter-sm text-light-on-surface">
                <span class="inline-flex items-center justify-center w-9 h-9 rounded-full bg-brand-cobalt text-brand-silver font-headline text-label-md tracking-tight shadow-sm">
                  NC
                </span>
                <span class="font-headline text-title-lg text-light-on-surface tracking-tight">
                  NewCaps
                </span>
              </a>

              <div class="hidden sm:flex items-center gap-gutter-sm">
                <a
                  routerLink="/projects"
                  routerLinkActive="bg-light-surface-container-low text-light-primary"
                  class="rounded-full px-gutter-md py-1.5 font-label text-label-lg text-light-on-surface-variant hover:text-light-primary transition-colors duration-state-change"
                >
                  Projects
                </a>
                <a
                  routerLink="/"
                  routerLinkActive="bg-light-surface-container-low text-light-primary"
                  [routerLinkActiveOptions]="{ exact: true }"
                  class="rounded-full px-gutter-md py-1.5 font-label text-label-lg text-light-on-surface-variant hover:text-light-primary transition-colors duration-state-change"
                >
                  Upload
                </a>
              </div>
            </div>

            <div class="flex items-center gap-gutter-sm">
              <a
                routerLink="/"
                class="inline-flex items-center justify-center gap-gutter-xs rounded-full bg-light-primary text-light-on-primary px-gutter-lg py-2 font-label text-label-lg shadow-md hover:bg-light-primary-container transition-colors duration-state-change"
              >
                <span class="material-symbols-outlined text-label-lg" aria-hidden="true">add</span>
                <span>New Video</span>
              </a>
            </div>
          </nav>
        </header>
      }

      <main class="relative z-10 flex-1 flex flex-col">
        <router-outlet />
      </main>
    </div>
  `,
})
export class App implements AfterViewInit, OnDestroy {
  private readonly router = inject(Router);
  @ViewChild('bgParticles') bgCanvas?: ElementRef<HTMLCanvasElement>;

  isEditorRoute = signal(false);
  private animFrameId = 0;
  private resizeListener = () => {};

  constructor() {
    this.isEditorRoute.set(this.router.url.startsWith('/editor'));
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        this.isEditorRoute.set(e.urlAfterRedirects.startsWith('/editor'));
      });
  }

  ngAfterViewInit(): void {
    this.initCoolParticles();
  }

  ngOnDestroy(): void {
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
    }
    window.removeEventListener('resize', this.resizeListener);
  }

  private initCoolParticles(): void {
    const canvas = this.bgCanvas?.nativeElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced =
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const palette = [
      'rgba(16, 10, 196, 0.14)',
      'rgba(13, 148, 136, 0.14)',
      'rgba(84, 88, 156, 0.16)',
      'rgba(150, 156, 255, 0.25)',
    ];

    let w = 0;
    let h = 0;
    let particles: {
      x: number;
      y: number;
      r: number;
      vx: number;
      vy: number;
      color: string;
      soft: boolean;
    }[] = [];

    const resize = () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    };

    const createParticles = () => {
      particles = Array.from({ length: 28 }, (_, i) => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: i % 5 === 0 ? 38 + Math.random() * 40 : 4 + Math.random() * 9,
        vx: (Math.random() - 0.5) * 0.4,
        vy: -0.15 - Math.random() * 0.35,
        color: palette[i % palette.length],
        soft: i % 5 === 0,
      }));
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const p of particles) {
        ctx.beginPath();
        if (p.soft) {
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
          g.addColorStop(0, p.color);
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        } else {
          ctx.fillStyle = p.color;
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        }
        ctx.fill();

        if (!reduced) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.y < -p.r) {
            p.y = h + p.r;
            p.x = Math.random() * w;
          }
          if (p.x < -p.r) p.x = w + p.r;
          if (p.x > w + p.r) p.x = -p.r;
        }
      }
      if (!reduced) {
        this.animFrameId = requestAnimationFrame(draw);
      }
    };

    resize();
    createParticles();
    draw();
    this.resizeListener = () => {
      resize();
      createParticles();
    };
    window.addEventListener('resize', this.resizeListener);
  }
}