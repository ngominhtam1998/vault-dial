const MUTE_STORAGE_KEY = 'vault_dial_muted_v1';

class VaultAudioEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean;

  constructor() {
    let saved = false;
    try {
      saved = window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      saved = false;
    }
    this.muted = saved;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? '1' : '0');
    } catch {
      // ignore storage errors in restricted webviews
    }
    if (!this.muted) {
      this.playDialClick(1);
    }
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /** Crisp Swiss brass mechanical safe-tumbler click */
  public playDialClick(direction: 1 | -1 = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Short metallic detent ping
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const startFreq = direction > 0 ? 1520 : 1260;
    const endFreq = direction > 0 ? 780 : 640;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.026);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.032);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.036);

    // 2. Micro band-pass noise snap for knurled ratchet click
    const len = Math.floor(ctx.sampleRate * 0.015);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2900, now);
    filter.Q.setValueAtTime(3.2, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.08, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.015);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
  }

  /** Subtle velvet/brass tap when selecting a tumbler slot */
  public playDialFocus(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.02);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.024);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.026);
  }

  /** Heavy mechanical brass lever pull + pin feedback cascade */
  public playCrackSequence(exact: number, near: number, dead: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Heavy spring latch clunk
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(175, now);
    thud.frequency.exponentialRampToValueAtTime(62, now + 0.09);
    thudGain.gain.setValueAtTime(0.18, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    thud.connect(thudGain);
    thudGain.connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.12);

    // Staggered pin chimes (4 pins total)
    const pins: Array<'exact' | 'near' | 'dead'> = [
      ...Array<'exact'>(exact).fill('exact'),
      ...Array<'near'>(near).fill('near'),
      ...Array<'dead'>(dead).fill('dead'),
    ];

    pins.forEach((kind, idx) => {
      const t = now + 0.09 + idx * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      if (kind === 'exact') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(880 + idx * 110, t);
        gain.gain.setValueAtTime(0.11, t);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.18);
      } else if (kind === 'near') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520 + idx * 30, t);
        gain.gain.setValueAtTime(0.085, t);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.11);
      } else {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(210, t);
        osc.frequency.exponentialRampToValueAtTime(135, t + 0.055);
        gain.gain.setValueAtTime(0.055, t);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.065);
      }
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  /** Heavy vault bolt retract + resonant Swiss brass triumph chord */
  public playVaultUnlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Double vault steel bolt slide clunk
    [0, 0.11].forEach((offset, idx) => {
      const bolt = ctx.createOscillator();
      const bGain = ctx.createGain();
      bolt.type = 'sawtooth';
      bolt.frequency.setValueAtTime(idx === 0 ? 140 : 185, now + offset);
      bolt.frequency.exponentialRampToValueAtTime(58, now + offset + 0.09);
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(520, now + offset);
      bGain.gain.setValueAtTime(0.16, now + offset);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.11);
      bolt.connect(lowpass);
      lowpass.connect(bGain);
      bGain.connect(ctx.destination);
      bolt.start(now + offset);
      bolt.stop(now + offset + 0.12);
    });

    // Warm Swiss brass chime arpeggio (C5 - E5 - G5 - B5)
    const freqs = [523.25, 659.25, 783.99, 987.77];
    freqs.forEach((f, idx) => {
      const t = now + 0.22 + idx * 0.08;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.0007, t + 0.65);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.68);
    });
  }

  /** Restrained crimson vault lockout alarm */
  public playVaultSealed(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [0, 0.2].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(290, now + offset);
      osc.frequency.exponentialRampToValueAtTime(200, now + offset + 0.16);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(700, now + offset);
      gain.gain.setValueAtTime(0.1, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.17);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.18);
    });
  }
}

export const vaultAudio = new VaultAudioEngine();
