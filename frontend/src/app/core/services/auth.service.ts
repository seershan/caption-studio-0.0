import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiService } from './api.service';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatar_url?: string | null;
  has_password: boolean;
  google_linked: boolean;
  created_at?: string;
}

interface AuthResponse {
  authenticated: boolean;
  user: AuthUser | null;
  unclaimed_projects: number;
}

interface AuthConfigResponse {
  google_client_id: string;
  google_enabled: boolean;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly base = `${this.api.baseUrl}/auth`;

  user = signal<AuthUser | null>(null);
  unclaimedProjects = signal(0);
  googleClientId = signal('');
  googleEnabled = signal(false);
  initialized = signal(false);
  accountModalOpen = signal(false);

  isAuthenticated = computed(() => !!this.user());
  initials = computed(() => {
    const u = this.user();
    if (!u) return '?';
    const parts = (u.name || u.email).trim().split(/\s+/);
    return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'U';
  });

  private async request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const res = await fetch(this.base + path, {
      method,
      credentials: 'include',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      let msg = 'Authentication request failed';
      try {
        msg = (await res.json()).detail || msg;
      } catch {}
      throw new Error(msg);
    }
    return res.json();
  }

  async init(): Promise<void> {
    try {
      const [cfg, me] = await Promise.all([
        this.request<AuthConfigResponse>('/config'),
        this.request<AuthResponse>('/me'),
      ]);
      this.googleClientId.set(cfg.google_client_id);
      this.googleEnabled.set(cfg.google_enabled);
      this.user.set(me.user);
      this.unclaimedProjects.set(me.unclaimed_projects || 0);
    } catch {
      this.user.set(null);
    } finally {
      this.initialized.set(true);
    }
  }

  async refresh(): Promise<void> {
    try {
      const me = await this.request<AuthResponse>('/me');
      this.user.set(me.user);
      this.unclaimedProjects.set(me.unclaimed_projects || 0);
    } catch {
      this.user.set(null);
    }
  }

  async signup(name: string, email: string, password: string): Promise<AuthUser> {
    const res = await this.request<AuthResponse>('/signup', 'POST', { name, email, password });
    this.user.set(res.user);
    this.unclaimedProjects.set(res.unclaimed_projects || 0);
    return res.user!;
  }

  async login(email: string, password: string): Promise<AuthUser> {
    const res = await this.request<AuthResponse>('/login', 'POST', { email, password });
    this.user.set(res.user);
    this.unclaimedProjects.set(res.unclaimed_projects || 0);
    return res.user!;
  }

  async loginWithGoogle(credential: string): Promise<AuthUser> {
    const res = await this.request<AuthResponse>('/google', 'POST', { credential });
    this.user.set(res.user);
    this.unclaimedProjects.set(res.unclaimed_projects || 0);
    return res.user!;
  }

  async logout(): Promise<void> {
    await this.request('/logout', 'POST');
    this.user.set(null);
    this.accountModalOpen.set(false);
    await this.refresh();
  }

  async updateProfile(name: string): Promise<void> {
    const res = await this.request<{ user: AuthUser }>('/profile', 'PATCH', { name });
    this.user.set(res.user);
  }

  async changePassword(newPassword: string, currentPassword?: string): Promise<void> {
    const res = await this.request<{ user: AuthUser }>('/change-password', 'POST', {
      current_password: currentPassword || null,
      new_password: newPassword,
    });
    this.user.set(res.user);
  }

  async claimLocalProjects(): Promise<number> {
    const res = await this.request<{ claimed_projects: number }>('/claim-local', 'POST');
    this.unclaimedProjects.set(0);
    return res.claimed_projects;
  }
}