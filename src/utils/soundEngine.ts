/**
 * Web Audio API luxury ceremonial synthesizer for the lottery stage.
 * Produces crisp mechanical wheel peg ticks, celebratory confetti pop,
 * upbeat joyful melody fanfare, and sparkling glockenspiel chimes —
 * zero external audio assets required.
 */
class GalaSoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Crisp wooden/brass mechanical peg click as the wheel passes a pin.
   * Pitch rises slightly with spin speed for authentic tactile feedback.
   */
  public playWheelTick(speedFactor: number = 0.5): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = 'triangle';
    const baseFreq = 680 + Math.min(1, Math.max(0, speedFactor)) * 420;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.032);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.Q.setValueAtTime(1.8, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.042);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.045);
  }

  /**
   * Ceremonial whoosh + rising golden harp shimmer when initiating a draw.
   */
  public playStartWhoosh(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [392.0, 493.88, 587.33, 783.99, 987.77]; // G4 B4 D5 G5 B5

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.045;
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  /**
   * Bright chime when a reel locks in or vortex focuses on a winner.
   */
  public playReelLock(columnIndex: number = 0): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const scale = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    const freq = scale[columnIndex % scale.length];

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.42);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  /**
   * Joyful, upbeat Christmas Jingle Bells celebratory fanfare + confetti pop + sleigh-bell chimes!
   */
  public playVictoryFanfare(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Confetti cannon crisp pop
    const bufferSize = Math.floor(ctx.sampleRate * 0.14);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.setValueAtTime(1450, now);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.18, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);

    // 2. Cheerful Christmas Jingle Bells motif (E5 E5 E5 · E5 E5 E5 · E5 G5 C5 D5 E5 -> C6!)
    const melody: Array<{ freq: number; offset: number; duration: number; vol: number }> = [
      { freq: 659.25, offset: 0.02, duration: 0.13, vol: 0.15 }, // E5
      { freq: 659.25, offset: 0.16, duration: 0.13, vol: 0.15 }, // E5
      { freq: 659.25, offset: 0.30, duration: 0.24, vol: 0.17 }, // E5
      { freq: 659.25, offset: 0.56, duration: 0.13, vol: 0.15 }, // E5
      { freq: 783.99, offset: 0.70, duration: 0.14, vol: 0.16 }, // G5
      { freq: 523.25, offset: 0.84, duration: 0.14, vol: 0.15 }, // C5
      { freq: 587.33, offset: 0.98, duration: 0.14, vol: 0.15 }, // D5
      { freq: 659.25, offset: 1.12, duration: 0.28, vol: 0.18 }, // E5
      { freq: 1046.5, offset: 1.38, duration: 0.78, vol: 0.20 }, // C6 festive finale
    ];

    melody.forEach(({ freq, offset, duration, vol }) => {
      const t = now + offset;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.type = 'triangle';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(freq, t);
      osc2.frequency.setValueAtTime(freq * 2, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + duration);

      const harmonicGain = ctx.createGain();
      harmonicGain.gain.setValueAtTime(0.34, t);

      osc1.connect(gain);
      osc2.connect(harmonicGain);
      harmonicGain.connect(gain);
      gain.connect(ctx.destination);

      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + duration + 0.04);
      osc2.stop(t + duration + 0.04);
    });

    // 3. Warm festive Cmaj9 chord sustain at climax
    const chord = [261.63, 329.63, 392.0, 493.88, 587.33];
    chord.forEach((freq) => {
      const t = now + 1.38;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.055, t + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0006, t + 1.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1.5);
    });

    // 4. Sparkling sleigh-bell glockenspiel shimmer cascade
    const sleighBells = [1567.98, 2093.0, 2637.02, 3135.96, 2637.02, 3135.96];
    sleighBells.forEach((freq, i) => {
      const t = now + 1.42 + i * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.065, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }
}

export const soundEngine = new GalaSoundEngine();
