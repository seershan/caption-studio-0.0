import { inject, Injectable, signal } from '@angular/core';
import { ApiService } from '../../core/services/api.service';

interface Face {
  id: string;
  family: string;
  name: string;
}

@Injectable({ providedIn: 'root' })
export class FontLibrary {
  private base = inject(ApiService).baseUrl + '/fonts';
  private loaded = new Map<string, FontFace>();
  faces = signal<Face[]>([]);

  private async request<T>(path = '', options?: RequestInit): Promise<T> {
    const res = await fetch(this.base + path, options);
    if (!res.ok) throw new Error((await res.json()).detail || 'Font request failed');
    return res.json();
  }

  async refresh() {
    this.faces.set(await this.request<Face[]>());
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
  }
}
