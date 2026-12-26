import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: ` @if (!router.url.startsWith('/editor')) {
      <header class="library-bar">
        <a routerLink="/projects"><strong>◧ NewCaps</strong></a>
        <a routerLink="/projects" routerLinkActive="selected">Library</a>
        <a routerLink="/" routerLinkActive="selected" [routerLinkActiveOptions]="{ exact: true }"
          >Import</a
        >
        <span style="flex:1"></span><small>● Local workspace</small>
      </header>
    }
    <router-outlet />`,
})
export class App {
  router = inject(Router);
}
