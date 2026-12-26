import { inject, Injectable, signal } from '@angular/core';
import { ApiService } from '../../core/services/api.service';

export interface Face {
  id: string;
  family: string;
  name: string;
  source?: 'upload' | 'google' | 'apple';
  googleFamily?: string | null;
  variant?: string | null;
  label?: string;
}

export interface GoogleFontItem {
  family: string;
  category: string;
  variants: string[];
  installedId?: string | null;
}

export interface GoogleCatalogResponse {
  source: 'api' | 'curated';
  hasApiKey: boolean;
  total: number;
  items: GoogleFontItem[];
}

@Injectable({ providedIn: 'root' })
export class FontLibrary {
  private base = inject(ApiService).baseUrl + '/fonts';
  private loaded = new Map<string, FontFace>();
  private previewedFamilies = new Set<string>();
  private catalogLoaded = false;

  faces = signal<Face[]>([]);
  googleFonts = signal<GoogleFontItem[]>([]);
  googleSource = signal<'api' | 'curated'>('curated');
  hasGoogleApiKey = signal(false);
  loadingCatalog = signal(false);

  private async request<T>(path = '', options?: RequestInit): Promise<T> {
    const res = await fetch(this.base + path, options);
    if (!res.ok) {
      let msg = 'Font request failed';
      try {
        msg = (await res.json()).detail || msg;
      } catch {
        // Ignore parse error
      }
      throw new Error(msg);
    }
    return res.json();
  }

  async refresh() {
    this.faces.set(await this.request<Face[]>());
  }

  async loadGoogleCatalog(force = false) {
    if (this.catalogLoaded && !force) return;
    this.loadingCatalog.set(true);
    try {
      const res = await this.request<GoogleCatalogResponse>('/google');
      this.googleFonts.set(res.items);
      this.googleSource.set(res.source);
      this.hasGoogleApiKey.set(res.hasApiKey);
      this.catalogLoaded = true;
    } finally {
      this.loadingCatalog.set(false);
    }
  }

  /** Batch-load lightweight Google Fonts CSS so visible rows render in their real typeface */
  preloadPreviews(families: string[]) {
    const needed = families.filter((f) => f && !this.previewedFamilies.has(f)).slice(0, 24);
    if (!needed.length) return;
    needed.forEach((f) => this.previewedFamilies.add(f));

    const query = needed
      .map((f) => 'family=' + encodeURIComponent(f).replace(/%20/g, '+'))
      .join('&');
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?${query}&display=swap`;
    document.head.appendChild(link);
  }

  async installGoogle(
    family: string,
    variant = '700',
    source: 'google' | 'apple' = 'google',
    label?: string,
  ): Promise<Face> {
    const face = await this.request<Face>('/google/install', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ family, variant, source, label }),
    });
    await this.refresh();
    // Update installed badge in catalog without full reload
    this.googleFonts.update((list) =>
      list.map((item) =>
        item.family.toLowerCase() === family.toLowerCase()
          ? { ...item, installedId: face.id }
          : item,
      ),
    );
    return face;
  }

  async upload(file: File) {
    if (file.size > 16 * 1024 * 1024) throw new Error('Maximum font size is 16 MiB');
    const form = new FormData();
    form.append('file', file);
    const face = await this.request<Face>('/upload', { method: 'POST', body: form });
    await this.refresh();
    return face.id;
  }

  async use(id: string) {
    const alias = 'NC' + id;
    if (!this.loaded.has(id)) {
      const f = new FontFace(alias, 'url("' + this.base + '/' + id + '/file")');
      await f.load();
      document.fonts.add(f);
      this.loaded.set(id, f);
    }
    return alias;
  }

  async remove(id: string) {
    await this.request('/' + id, { method: 'DELETE' });
    const f = this.loaded.get(id);
    if (f) document.fonts.delete(f);
    this.loaded.delete(id);
    await this.refresh();
    this.googleFonts.update((list) =>
      list.map((item) => (item.installedId === id ? { ...item, installedId: null } : item)),
    );
  }
}