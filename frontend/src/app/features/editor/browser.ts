import { Component, inject, signal, effect, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Studio, Asset } from './studio';
import { painted, retext, range, looks, starters, neutral, conform, clip } from './timeline-model';
@Component({
  selector: 'nc-browser',
  standalone: true,
  imports: [FormsModule],
  template: ` <div class="bar tabs">
      @for (t of ['Transcript', 'Audio', 'Effects']; track t) {
        <button [class.on]="s.browser() === t" (click)="s.browser.set(t)">{{ t }}</button>
      }
    </div>
    @switch (s.browser()) {
      @case ('Transcript') {
        <div class="line find">
          <input placeholder="Find" [(ngModel)]="find" /><input
            placeholder="Replace"
            [(ngModel)]="replacement"
          /><button (click)="replace()">All</button>
        </div>
        <div class="scroll">
          <button (click)="reloadSource()">Restore source transcript</button>
          @for (c of s.state().caps; track $index; let i = $index) {
            @if (!find || c.text.toLowerCase().includes(find.toLowerCase())) {
              <section class="cue" [class.active]="i === s.active()">
                <div class="line">
                  <button (click)="s.seek(c.start); s.select('caps', i)">
                    <code>{{ s.stamp(c.start) }}</code></button
                  ><span class="spacer"></span
                  ><button (click)="s.split(s.time(), { kind: 'caps', index: i })">Split</button
                  ><button (click)="merge(i)">Merge</button>
                </div>
                <textarea
                  rows="2"
                  [id]="'cue' + i"
                  [ngModel]="c.text"
                  (focus)="s.selected.set({ kind: 'caps', index: i })"
                  (ngModelChange)="text(i, $event)"
                ></textarea>
                <div class="line">
                  @for (k of badges()[i]; track $index) {
                    <small class="badge">{{ k.text }}</small>
                  }
                </div>
              </section>
            }
          }
          <button (click)="add()">+ Caption at playhead</button>
        </div>
      }
      @case ('Audio') {
        <div class="scroll">
          <input
            #audio
            hidden
            type="file"
            accept=".mp3,.wav,.m4a,.aac,.ogg"
            (change)="upload(audio)"
          />
          <button class="primary" [disabled]="busy()" (click)="audio.click()">
            {{ busy() ? 'Importing…' : '+ Import audio' }}
          </button>
          <p>Drag a sound to A2 or A3, or add it at the playhead.</p>
          @for (a of s.assets(); track a.id) {
            <section
              class="sound"
              draggable="true"
              (dragstart)="$event.dataTransfer?.setData('text/plain', a.id)"
            >
              <strong>{{ a.name }}</strong>
              <audio
                controls
                preload="none"
                [src]="s.api.storageUrl + '/audio/' + a.id + '.m4a'"
              ></audio>
              <button (click)="s.add(a)">+ Music</button><button (click)="s.add(a, 3)">+ SFX</button
              ><button (click)="erase(a)">Delete</button>
            </section>
          }
        </div>
      }
      @default {
        <div class="scroll effects">
          <h4>Caption styles</h4>
          @for (p of styles; track p[0]) {
            <button (click)="s.patch(p[1])">{{ p[0] }}</button>
          }
          @for (p of s.presets(); track p.id) {
            <button (click)="use(p.config)">★ {{ p.name }}</button>
          }
          <h4>Color looks</h4>
          @for (l of names; track l) {
            <button (click)="look(l)">{{ l }}</button>
          }
          <h4>Transitions · select V1</h4>
          @for (k of ['fadeIn', 'fadeOut', 'dissolve']; track k) {
            <button (click)="transition(k)">{{ k }} · 0.5s</button>
          }
        </div>
      }
    }`,
})
export class BrowserPanel {
  s = inject(Studio);
  find = '';
  replacement = '';
  busy = signal(false);
  styles = Object.entries(starters);
  names = Object.keys(looks);
  constructor() {
    effect(() => {
      const i = this.s.active();
      if (i >= 0 && this.s.playing())
        requestAnimationFrame(() =>
          document.getElementById('cue' + i)?.scrollIntoView({ block: 'nearest' }),
        );
    });
  }
  badges = computed(() => {
    const d = this.s.state();
    return d.caps.map((c) => painted(c, d.style).words.filter((w) => w.emphasis));
  });
  async reloadSource() {
    if (
      !confirm(
        'Replace edited captions with the latest source transcript, mapped through the video edits?',
      )
    )
      return;
    try {
      const source = await this.s.request('/captions/' + this.s.project()!.id);
      this.s.change((d) => {
        const v = clip(this.s.project()!.duration!);
        const raw = { ...d, video: [v], caps: source };
        d.caps = d.video.flatMap((c) => {
          const from = { ...raw, video: [{ ...v, id: c.id }] };
          const dest = { ...d, video: [c] };
          conform(from, dest);
          const at = this.s.story().find((x) => x.id === c.id)!.at;
          return dest.caps.map((c) => range(c, c.start + at, c.end + at));
        });
      });
    } catch (e) {
      this.s.fail(e);
    }
  }
  add() {
    const start = this.s.time(),
      end = Math.min(start + 2, this.s.duration());
    if (end <= start) return;
    this.s.change((d) => {
      const c = { start, end, text: '', words: [] };
      retext(c, 'New caption');
      d.caps.push(c);
      d.caps.sort((a, b) => a.start - b.start);
    });
  }
  text(i: number, t: string) {
    this.s.change((d) => retext(d.caps[i], t), 'text' + i);
  }
  replace() {
    if (!this.find) return;
    const term = this.find.toLowerCase();
    this.s.change((d) => {
      for (const c of d.caps) {
        let rest = c.text,
          result = '',
          i = 0;
        while ((i = rest.toLowerCase().indexOf(term)) >= 0) {
          result += rest.slice(0, i) + this.replacement;
          rest = rest.slice(i + term.length);
        }
        if (result + rest !== c.text) retext(c, result + rest);
      }
    });
  }
  merge(i: number) {
    if (!this.s.state().caps[i + 1]) return;
    this.s.change((d) => {
      const a = d.caps[i],
        b = d.caps[i + 1];
      a.text += ' ' + b.text;
      a.end = b.end;
      a.words.push(...b.words);
      d.caps.splice(i + 1, 1);
    });
  }
  async upload(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    this.busy.set(true);
    const body = new FormData();
    body.append('file', file);
    try {
      await this.s.request('/audio', 'POST', body);
      await this.s.refresh();
    } catch (e) {
      this.s.fail(e);
    } finally {
      input.value = '';
      this.busy.set(false);
    }
  }
  async erase(a: Asset) {
    if (!confirm('Delete ' + a.name + ' from the local bin?')) return;
    try {
      await this.s.save();
      await this.s.request('/audio/' + a.id, 'DELETE');
      await this.s.refresh();
    } catch (e) {
      this.s.fail(e);
    }
  }
  async use(p: (typeof starters)[string]) {
    const copy = { ...p };
    await this.s.face(copy);
    this.s.patch(copy);
  }
  look(l: string) {
    this.s.bypass.set(false);
    this.s.change((d) => (d.grade = { ...neutral, ...looks[l] }));
    this.s.tab.set('Color');
  }
  transition(k: string) {
    const sel = this.s.selected();
    if (sel.kind !== 'video' || (k === 'dissolve' && !sel.index)) {
      this.s.error.set('Select a video clip. A dissolve needs a preceding clip.');
      return;
    }
    this.s.change((d) => Object.assign(d.video[sel.index], { [k]: 0.5 }), '', k === 'dissolve');
  }
}
