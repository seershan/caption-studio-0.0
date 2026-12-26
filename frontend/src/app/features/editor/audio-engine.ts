import { Clip, State, clamp } from './timeline-model';
export class AudioEngine {
  ctx?: AudioContext;
  private gains = new Map<HTMLMediaElement, GainNode>();
  private sources = new Map<string, HTMLAudioElement>();
  private meters: AnalyserNode[] = [];
  private master?: GainNode;
  start() {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext()),
        split = ctx.createChannelSplitter(2);
      this.master = ctx.createGain();
      this.master.connect(ctx.destination);
      this.master.connect(split);
      for (let i = 0; i < 2; i++) {
        const m = ctx.createAnalyser();
        m.fftSize = 512;
        split.connect(m, i);
        this.meters.push(m);
      }
    }
    void this.ctx.resume();
  }
  levels() {
    return this.meters.map((m) => {
      const buffer = new Float32Array(512);
      m.getFloatTimeDomainData(buffer);
      let peak = 0.0001;
      for (const x of buffer) peak = Math.max(peak, Math.abs(x));
      return Math.round(20 * Math.log10(peak));
    });
  }
  sync(
    el: HTMLMediaElement,
    c: Clip,
    t: number,
    play: boolean,
    rate: number,
    s: State,
    factor = 1,
  ) {
    const mix = s.tracks[c.track - 1],
      d = (c.end - c.start) / c.speed;
    const mute = c.muted || mix.mute || (s.tracks.some((a) => a.solo) && !mix.solo);
    const f = clamp(
      Math.min(c.audioIn ? t / c.audioIn : 1, c.audioOut ? (d - t) / c.audioOut : 1),
      0,
      1,
    );
    if (this.ctx) {
      if (!this.gains.has(el)) {
        const gain = this.ctx.createGain();
        this.ctx.createMediaElementSource(el).connect(gain);
        gain.connect(this.master!);
        this.gains.set(el, gain);
      }
      this.gains
        .get(el)!
        .gain.setTargetAtTime(
          mute ? 0 : c.gain * mix.gain * f * factor,
          this.ctx.currentTime,
          0.006,
        );
    }
    const time = c.start + t * c.speed;
    if (
      el.readyState >= 1 &&
      Math.abs(el.currentTime - time) > (play ? 0.085 : 0.001) &&
      (!el.seeking || !play)
    )
      el.currentTime = time;
    if (play) {
      const speed = clamp(c.speed * rate, 0.0625, 16);
      if (el.playbackRate !== speed) el.playbackRate = speed;
      if (el.paused && !el.ended) void el.play().catch(() => {});
    } else if (!el.paused) el.pause();
  }
  mix(s: State, t: number, play: boolean, rate: number, root: string) {
    for (const c of s.audio) {
      let el = this.sources.get(c.id);
      if (!el) {
        el = new Audio();
        el.crossOrigin = 'anonymous';
        el.preload = 'auto';
        el.onloadedmetadata = () => {
          if (el!.currentTime < c.start) el!.currentTime = c.start;
        };
        el.src = root + '/audio/' + c.asset + '.m4a';
        this.sources.set(c.id, el);
      }
      if (t >= c.at && t < c.at + (c.end - c.start) / c.speed)
        this.sync(el, c, t - c.at, play, rate, s);
      else el.pause();
    }
    for (const [id, el] of this.sources)
      if (!s.audio.some((c) => c.id === id)) {
        el.pause();
        this.gains.get(el)?.disconnect();
        this.gains.delete(el);
        this.sources.delete(id);
      }
  }
  stop() {
    for (const el of this.sources.values()) el.pause();
    void this.ctx?.close();
  }
}
