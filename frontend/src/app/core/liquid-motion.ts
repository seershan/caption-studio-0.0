interface GliderState {
  glider: HTMLSpanElement;
  x: number;
  w: number;
  initialized: boolean;
  flowTimer: number | null;
}

interface DetailsAnimState {
  anim: Animation;
  closing: boolean;
}

const STUDIO_LOGO_SVG = `
<span class="nc-logo-mark nc-studio-brand-mark" aria-hidden="true">
  <svg viewBox="0 0 64 64" fill="none">
    <defs>
      <linearGradient id="ncStBase" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#2e3244"/>
        <stop offset="50%" stop-color="#141723"/>
        <stop offset="100%" stop-color="#08090f"/>
      </linearGradient>
      <linearGradient id="ncStRim" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.78"/>
        <stop offset="35%" stop-color="#ffffff" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0.45"/>
      </linearGradient>
      <linearGradient id="ncStBeam" x1="19" y1="16" x2="45" y2="39" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#96e6ff"/>
        <stop offset="50%" stop-color="#2b98ff"/>
        <stop offset="100%" stop-color="#0a66ff"/>
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#ncStBase)"/>
    <path d="M16 5.5H48C53.5 5.5 58 9.5 58 15C46 11.2 18 11.2 6 15C6 9.5 10.5 5.5 16 5.5Z" fill="#ffffff" fill-opacity="0.14"/>
    <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="15.25" stroke="url(#ncStRim)" stroke-width="1.6"/>
    <rect x="17" y="15" width="7" height="25" rx="3.5" fill="#ffffff" fill-opacity="0.96"/>
    <rect x="40" y="15" width="7" height="25" rx="3.5" fill="#e6eeff" fill-opacity="0.9"/>
    <path d="M20.5 18.5L43.5 36.5" stroke="url(#ncStBeam)" stroke-width="7" stroke-linecap="round"/>
    <circle cx="20.5" cy="18.5" r="2.1" fill="#ffffff"/>
    <rect x="17" y="46" width="20" height="4.5" rx="2.25" fill="#ffffff"/>
    <rect x="40" y="46" width="7" height="4.5" rx="2.25" fill="#38a3ff"/>
  </svg>
</span>`;

const GLASS_CARD_SELECTOR = [
  'app-projects [class*="bg-light-surface-container"]',
  'app-upload [class*="bg-light-surface-container"]',
  'app-projects [class*="bg-white"]',
  'app-upload [class*="bg-white"]',
].join(', ');

const SHEEN_SELECTOR = [
  '.studio button',
  '.studio summary',
  '.library-bar .nav-pills a',
  '.library-bar .brand-link',
  '.nc-footer a',
  'app-projects button',
  'app-upload button',
].join(', ');

export function initLiquidMotion(): () => void {
  const states = new WeakMap<HTMLElement, GliderState>();
  const detailsAnims = new WeakMap<HTMLDetailsElement, DetailsAnimState>();
  const trackedBars = new Set<HTMLElement>();
  let rafSync = 0;
  let rafPointer = 0;
  let lastPointerEvent: PointerEvent | null = null;
  let activeSheenTarget: HTMLElement | null = null;
  let activeCardTarget: HTMLElement | null = null;

  const prefersReducedMotion = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ensureGlider = (bar: HTMLElement): GliderState => {
    let state = states.get(bar);
    if (!state) {
      const glider = document.createElement('span');
      glider.className = 'nc-liquid-glider';
      glider.setAttribute('aria-hidden', 'true');
      bar.classList.add('has-liquid-glider');
      bar.insertBefore(glider, bar.firstChild);
      state = { glider, x: 0, w: 0, initialized: false, flowTimer: null };
      states.set(bar, state);
      trackedBars.add(bar);
    }
    return state;
  };

  const syncBar = (bar: HTMLElement, allowFlow: boolean): void => {
    if (!bar.isConnected) {
      trackedBars.delete(bar);
      return;
    }

    const activeBtn = bar.querySelector<HTMLElement>('button.on');
    const state = ensureGlider(bar);

    if (!activeBtn || activeBtn.offsetWidth === 0) {
      state.glider.style.opacity = '0';
      return;
    }

    const x = activeBtn.offsetLeft;
    const w = activeBtn.offsetWidth;
    const moved = Math.abs(state.x - x) > 1.5 || Math.abs(state.w - w) > 1.5;

    if (!state.initialized) {
      state.glider.classList.add('no-motion');
      state.glider.style.setProperty('--tx', `${x}px`);
      state.glider.style.setProperty('--tw', `${w}px`);
      state.glider.style.opacity = '1';
      void state.glider.offsetWidth;
      state.glider.classList.remove('no-motion');
      state.x = x;
      state.w = w;
      state.initialized = true;
      return;
    }

    state.glider.style.opacity = '1';

    if (moved) {
      state.glider.style.setProperty('--tx', `${x}px`);
      state.glider.style.setProperty('--tw', `${w}px`);
      state.x = x;
      state.w = w;

      if (allowFlow && !prefersReducedMotion()) {
        state.glider.classList.remove('is-flowing');
        void state.glider.offsetWidth;
        state.glider.classList.add('is-flowing');
        if (state.flowTimer !== null) {
          window.clearTimeout(state.flowTimer);
        }
        state.flowTimer = window.setTimeout(() => {
          state.glider.classList.remove('is-flowing');
          state.flowTimer = null;
        }, 320);
      }
    }
  };

  // Smooth spring expand/collapse for Typography and all Studio <details> cards
  const onDetailsClick = (e: MouseEvent): void => {
    if (prefersReducedMotion()) return;
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;

    const summary = target.closest<HTMLElement>('.studio summary, .scrim summary');
    if (!summary) return;
    if (target.closest('button, input, select, a')) return;

    const details = summary.parentElement;
    if (!(details instanceof HTMLDetailsElement)) return;

    e.preventDefault();

    const running = detailsAnims.get(details);
    const currentHeight = details.getBoundingClientRect().height;
    const shouldOpen = running ? running.closing : !details.open;

    if (running) {
      running.anim.cancel();
      detailsAnims.delete(details);
    }

    const cs = window.getComputedStyle(details);
    const borderY =
      (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);

    details.style.overflow = 'hidden';

    if (shouldOpen) {
      details.classList.remove('nc-details-closing');
      details.classList.add('nc-details-opening');
      details.open = true;

      const endHeight = Math.max(details.scrollHeight + borderY, summary.offsetHeight + borderY);

      const anim = details.animate(
        [{ height: `${currentHeight}px` }, { height: `${endHeight}px` }],
        {
          duration: 340,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        }
      );

      detailsAnims.set(details, { anim, closing: false });

      const cleanup = () => {
        if (detailsAnims.get(details)?.anim === anim) {
          detailsAnims.delete(details);
          details.style.height = '';
          details.style.overflow = '';
          details.classList.remove('nc-details-opening');
        }
      };
      anim.onfinish = cleanup;
      anim.oncancel = cleanup;
    } else {
      details.classList.remove('nc-details-opening');
      details.classList.add('nc-details-closing');

      const endHeight = summary.offsetHeight + borderY;

      const anim = details.animate(
        [{ height: `${currentHeight}px` }, { height: `${endHeight}px` }],
        {
          duration: 250,
          easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
        }
      );

      detailsAnims.set(details, { anim, closing: true });

      anim.onfinish = () => {
        if (detailsAnims.get(details)?.anim === anim) {
          detailsAnims.delete(details);
          details.open = false;
          details.style.height = '';
          details.style.overflow = '';
          details.classList.remove('nc-details-closing');
        }
      };
      anim.oncancel = () => {
        if (detailsAnims.get(details)?.anim === anim) {
          detailsAnims.delete(details);
          details.style.height = '';
          details.style.overflow = '';
          details.classList.remove('nc-details-closing');
        }
      };
    }
  };

  // Automatically upgrade the Studio toolbar brand link with the crisp NewCaps SVG logo
  const enhanceStudioLogo = (): void => {
    document.querySelectorAll<HTMLAnchorElement>('.studio .top a').forEach((link) => {
      if (link.dataset['ncLogoDone']) return;
      const text = (link.textContent || '').trim();
      if (!text.toLowerCase().includes('newcaps')) return;

      link.dataset['ncLogoDone'] = '1';
      link.classList.add('nc-studio-brand');
      link.innerHTML = `${STUDIO_LOGO_SVG}<span>NewCaps</span>`;
    });
  };

  // Tag metric/detail boxes and cards for staggered liquid entrance & interactive tilt
  const enhanceGlassCards = (): void => {
    let idx = 0;
    document.querySelectorAll<HTMLElement>(GLASS_CARD_SELECTOR).forEach((card) => {
      if (card.dataset['ncCardDone']) return;
      if (card.tagName === 'BUTTON' || card.tagName === 'INPUT' || card.tagName === 'SELECT') return;

      card.dataset['ncCardDone'] = '1';
      card.classList.add('nc-glass-card');
      card.style.setProperty('--nc-stagger', `${Math.min(idx, 8) * 65}ms`);
      idx++;
    });
  };

  const syncAll = (allowFlow = true): void => {
    document.querySelectorAll<HTMLElement>('.studio .bar.tabs').forEach((bar) => {
      syncBar(bar, allowFlow);
    });
    enhanceStudioLogo();
    enhanceGlassCards();
  };

  const scheduleSync = (allowFlow = true): void => {
    if (rafSync) return;
    rafSync = window.requestAnimationFrame(() => {
      rafSync = 0;
      syncAll(allowFlow);
    });
  };

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      const el = m.target instanceof HTMLElement ? m.target : null;
      if (!el) continue;

      if (m.type === 'attributes') {
        if (el.closest('.bar.tabs')) {
          scheduleSync(true);
          return;
        }
      } else if (m.type === 'childList') {
        if (
          el.classList.contains('tabs') ||
          el.closest('.bar.tabs') ||
          el.matches('app-projects, app-upload, .studio, .route-stage') ||
          el.closest('app-projects, app-upload') ||
          el.querySelector?.('.bar.tabs, .studio .top a')
        ) {
          scheduleSync(false);
          return;
        }
      }
    }
  });

  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class'],
  });

  const clearCardTilt = (card: HTMLElement): void => {
    card.classList.remove('nc-card-hot');
    card.style.setProperty('--tilt-x', '0deg');
    card.style.setProperty('--tilt-y', '0deg');
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (prefersReducedMotion()) return;
    lastPointerEvent = e;
    if (rafPointer) return;

    rafPointer = window.requestAnimationFrame(() => {
      rafPointer = 0;
      const ev = lastPointerEvent;
      if (!ev) return;

      const node = ev.target instanceof Element ? ev.target : null;

      // 1. Specular sheen on interactive buttons, summaries & links
      const sheenTarget = node ? node.closest<HTMLElement>(SHEEN_SELECTOR) : null;
      if (activeSheenTarget && activeSheenTarget !== sheenTarget) {
        activeSheenTarget.style.removeProperty('--lg-mx');
        activeSheenTarget.style.removeProperty('--lg-my');
        activeSheenTarget = null;
      }
      if (sheenTarget) {
        const rect = sheenTarget.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const mx = ((ev.clientX - rect.left) / rect.width) * 100;
          const my = ((ev.clientY - rect.top) / rect.height) * 100;
          sheenTarget.style.setProperty('--lg-mx', `${mx.toFixed(1)}%`);
          sheenTarget.style.setProperty('--lg-my', `${my.toFixed(1)}%`);
          activeSheenTarget = sheenTarget;
        }
      }

      // 2. Animatic 3D liquid tilt + optical spotlight on detail boxes & glass cards
      const cardTarget = node ? node.closest<HTMLElement>('.nc-glass-card') : null;
      if (activeCardTarget && activeCardTarget !== cardTarget) {
        clearCardTilt(activeCardTarget);
        activeCardTarget = null;
      }
      if (cardTarget) {
        const rect = cardTarget.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const px = (ev.clientX - rect.left) / rect.width;
          const py = (ev.clientY - rect.top) / rect.height;
          const rx = (0.5 - py) * 5.5;
          const ry = (px - 0.5) * 6.5;
          cardTarget.classList.add('nc-card-hot');
          cardTarget.style.setProperty('--lg-mx', `${(px * 100).toFixed(1)}%`);
          cardTarget.style.setProperty('--lg-my', `${(py * 100).toFixed(1)}%`);
          cardTarget.style.setProperty('--tilt-x', `${rx.toFixed(2)}deg`);
          cardTarget.style.setProperty('--tilt-y', `${ry.toFixed(2)}deg`);
          activeCardTarget = cardTarget;
        }
      }
    });
  };

  const onPointerLeave = (): void => {
    if (activeCardTarget) {
      clearCardTilt(activeCardTarget);
      activeCardTarget = null;
    }
  };

  const onResize = (): void => scheduleSync(false);

  document.addEventListener('click', onDetailsClick);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('mouseleave', onPointerLeave, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });

  scheduleSync(false);

  return () => {
    observer.disconnect();
    document.removeEventListener('click', onDetailsClick);
    window.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('mouseleave', onPointerLeave);
    window.removeEventListener('resize', onResize);
    if (rafSync) window.cancelAnimationFrame(rafSync);
    if (rafPointer) window.cancelAnimationFrame(rafPointer);
    trackedBars.forEach((bar) => {
      const st = states.get(bar);
      if (st?.flowTimer) window.clearTimeout(st.flowTimer);
      st?.glider.remove();
      bar.classList.remove('has-liquid-glider');
    });
    trackedBars.clear();
  };
}