type Ctx = AudioContext;

export class MatchAudio {
  enabled: boolean;
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private ambSrc: AudioBufferSourceNode | null = null;
  private ambGain: GainNode | null = null;

  constructor() {
    this.enabled = true;
  }

  setEnabled(v: boolean): void {
    this.enabled = v;
    try {
      if (this.master && this.ctx) this.master.gain.setTargetAtTime(v ? 1 : 0, this.ctx.currentTime, 0.05);
      if (v && this.ctx?.state === "suspended") void this.ctx.resume().catch(() => undefined);
    } catch {
      /* ignore */
    }
  }

  private getCtx(): Ctx | null {
    if (!this.enabled || typeof window === "undefined") return null;
    try {
      if (!this.ctx) {
        const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
        const C = w.AudioContext ?? w.webkitAudioContext;
        if (!C) return null;
        this.ctx = new C();
        this.master = this.ctx.createGain();
        this.master.gain.value = 1;
        this.master.connect(this.ctx.destination);
        const len = this.ctx.sampleRate * 2;
        this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
      return this.ctx;
    } catch {
      return null;
    }
  }

  private noiseBurst(ctx: Ctx, freq: number, q: number, peak: number, attack: number, dur: number): void {
    if (!this.noise || !this.master) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  whistle(kind: "short" | "long" | "triple"): void {
    try {
      const ctx = this.getCtx();
      if (!ctx || !this.master) return;
      const blasts: [number, number][] =
        kind === "short" ? [[0, 0.25]] : kind === "long" ? [[0, 0.9]] : [[0, 0.3], [0.4, 0.3], [0.8, 1.0]];
      for (const [off, dur] of blasts) {
        const t = ctx.currentTime + off;
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.value = 2800 + Math.random() * 400;
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 28;
        const lfoGain = ctx.createGain();
        lfoGain.gain.value = 120;
        lfo.connect(lfoGain).connect(osc.frequency);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
        g.gain.setValueAtTime(0.18, t + dur - 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(g).connect(this.master);
        osc.start(t);
        lfo.start(t);
        osc.stop(t + dur + 0.02);
        lfo.stop(t + dur + 0.02);
      }
    } catch {
      /* ignore */
    }
  }

  kick(): void {
    try {
      const ctx = this.getCtx();
      if (!ctx || !this.master) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(160, t);
      osc.frequency.exponentialRampToValueAtTime(50, t + 0.1);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.35, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.15);
      this.noiseBurst(ctx, 2500, 1, 0.15, 0.003, 0.04);
    } catch {
      /* ignore */
    }
  }

  netHit(): void {
    try {
      const ctx = this.getCtx();
      if (!ctx) return;
      this.noiseBurst(ctx, 900, 0.7, 0.25, 0.01, 0.35);
    } catch {
      /* ignore */
    }
  }

  goalCrowd(): void {
    try {
      const ctx = this.getCtx();
      if (!ctx) return;
      this.noiseBurst(ctx, 1000, 0.8, 0.5, 0.4, 3.2);
      this.noiseBurst(ctx, 2200, 1.2, 0.25, 0.5, 3.0);
      if (this.ambGain) {
        const t = ctx.currentTime;
        this.ambGain.gain.setTargetAtTime(0.18, t, 0.2);
        this.ambGain.gain.setTargetAtTime(0.06, t + 3, 0.8);
      }
    } catch {
      /* ignore */
    }
  }

  ooh(): void {
    try {
      const ctx = this.getCtx();
      if (!ctx) return;
      this.noiseBurst(ctx, 700, 1.5, 0.3, 0.25, 1.2);
    } catch {
      /* ignore */
    }
  }

  crowdAmbience(start: boolean): void {
    try {
      if (!start) {
        if (this.ambSrc && this.ambGain && this.ctx) {
          const src = this.ambSrc;
          this.ambGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.3);
          src.stop(this.ctx.currentTime + 1.5);
        }
        this.ambSrc = null;
        this.ambGain = null;
        return;
      }
      const ctx = this.getCtx();
      if (!ctx || !this.noise || !this.master || this.ambSrc) return;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 500;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 1500;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.setTargetAtTime(0.06, ctx.currentTime, 0.8);
      src.connect(hp).connect(lp).connect(g).connect(this.master);
      src.start();
      this.ambSrc = src;
      this.ambGain = g;
    } catch {
      /* ignore */
    }
  }

  dispose(): void {
    try {
      this.ambSrc?.stop();
    } catch {
      /* ignore */
    }
    this.ambSrc = null;
    this.ambGain = null;
    try {
      void this.ctx?.close().catch(() => undefined);
    } catch {
      /* ignore */
    }
    this.ctx = null;
    this.master = null;
    this.noise = null;
  }
}
