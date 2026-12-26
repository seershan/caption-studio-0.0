import { Component, Input } from '@angular/core';

let nextLogoUid = 0;

@Component({
  selector: 'nc-logo',
  standalone: true,
  template: `
    <span
      class="nc-logo-mark"
      [style.width.px]="size"
      [style.height.px]="size"
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" fill="none">
        <defs>
          <linearGradient [attr.id]="id('base')" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#2e3244"/>
            <stop offset="50%" stop-color="#141723"/>
            <stop offset="100%" stop-color="#08090f"/>
          </linearGradient>
          <radialGradient
            [attr.id]="id('glow')"
            cx="0"
            cy="0"
            r="1"
            gradientUnits="userSpaceOnUse"
            gradientTransform="translate(46 44) rotate(-135) scale(42)"
          >
            <stop offset="0%" stop-color="#0a84ff" stop-opacity="0.48"/>
            <stop offset="100%" stop-color="#0a84ff" stop-opacity="0"/>
          </radialGradient>
          <linearGradient [attr.id]="id('rim')" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.78"/>
            <stop offset="32%" stop-color="#ffffff" stop-opacity="0.18"/>
            <stop offset="68%" stop-color="#64b5ff" stop-opacity="0.26"/>
            <stop offset="100%" stop-color="#ffffff" stop-opacity="0.45"/>
          </linearGradient>
          <linearGradient [attr.id]="id('beam')" x1="19" y1="16" x2="45" y2="39" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#96e6ff"/>
            <stop offset="50%" stop-color="#2b98ff"/>
            <stop offset="100%" stop-color="#0a66ff"/>
          </linearGradient>
          <linearGradient [attr.id]="id('bar')" x1="17" y1="46" x2="37" y2="50" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#ffffff"/>
            <stop offset="100%" stop-color="#cde4ff"/>
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx="16" [attr.fill]="'url(#' + id('base') + ')'"/>
        <rect x="2" y="2" width="60" height="60" rx="16" [attr.fill]="'url(#' + id('glow') + ')'"/>
        <path d="M16 5.5H48C53.5 5.5 58 9.5 58 15C46 11.2 18 11.2 6 15C6 9.5 10.5 5.5 16 5.5Z" fill="#ffffff" fill-opacity="0.14"/>
        <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="15.25" [attr.stroke]="'url(#' + id('rim') + ')'" stroke-width="1.5"/>
        <rect x="17" y="15" width="7" height="25" rx="3.5" fill="#ffffff" fill-opacity="0.96"/>
        <rect x="40" y="15" width="7" height="25" rx="3.5" fill="#e6eeff" fill-opacity="0.9"/>
        <path d="M20.5 18.5L43.5 36.5" [attr.stroke]="'url(#' + id('beam') + ')'" stroke-width="7" stroke-linecap="round"/>
        <circle cx="20.5" cy="18.5" r="2.1" fill="#ffffff" fill-opacity="0.96"/>
        <rect x="17" y="46" width="20" height="4.5" rx="2.25" [attr.fill]="'url(#' + id('bar') + ')'"/>
        <rect x="40" y="46" width="7" height="4.5" rx="2.25" fill="#38a3ff"/>
      </svg>
    </span>
  `,
})
export class NcLogoComponent {
  @Input() size = 30;
  private readonly uid = `ncLogo${++nextLogoUid}`;

  id(part: string): string {
    return `${this.uid}_${part}`;
  }
}