/**
 * The sound of a pen on paper, made on the spot: filtered noise whose loudness follows
 * how fast the tip is moving. There are no audio files; each pen is a different filter.
 */

export type Voice = 'fountain' | 'fineliner' | 'pencil' | 'marker' | 'highlighter' | 'eraser';

interface Timbre {
  /** Centre of the band of hiss that is let through, in Hz. */
  freq: number;
  /** How narrow that band is. */
  q: number;
  /** Loudness at full writing speed, 0–1. */
  level: number;
}

const TIMBRES: Record<Voice, Timbre> = {
  fountain: { freq: 2400, q: 0.7, level: 0.1 },
  fineliner: { freq: 3400, q: 1.1, level: 0.07 },
  pencil: { freq: 1700, q: 0.5, level: 0.16 },
  marker: { freq: 950, q: 0.7, level: 0.1 },
  highlighter: { freq: 700, q: 0.9, level: 0.08 },
  eraser: { freq: 420, q: 0.6, level: 0.12 },
};

/** Speed, in screen px per ms, at which a pen is as loud as it gets. */
const FULL_SPEED = 1.8;

/** How loud a pen should be at a given tip speed, 0–1. Slow strokes are quiet, not silent. */
export function loudness(speed: number): number {
  const s = Math.min(1, Math.max(0, speed) / FULL_SPEED);
  return s === 0 ? 0 : 0.12 + 0.88 * Math.pow(s, 0.8);
}

class InkSound {
  private enabled = true;
  private ctx: AudioContext | null = null;
  private filter: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;
  private timbre: Timbre | null = null;

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) this.stop();
  }

  /**
   * Browsers only let a page make sound after the person has touched it. Call this from
   * a tap or a lifted finger; it builds the audio graph the first time and is cheap after.
   */
  unlock(): void {
    if (!this.enabled) return;
    try {
      if (!this.ctx) this.build();
      if (this.ctx?.state === 'suspended') void this.ctx.resume();
    } catch {
      // No audio on this device; writing simply stays silent.
      this.ctx = null;
    }
  }

  private build(): void {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();

    // Two seconds of hiss, looped. Each sample leans on the last, which takes the harsh
    // edge off white noise and makes it sound like friction instead of static.
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      last = last * 0.55 + (Math.random() * 2 - 1) * 0.45;
      data[i] = last;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start();

    this.ctx = ctx;
    this.filter = filter;
    this.gain = gain;
  }

  /** The tip has touched down with this pen. */
  start(voice: Voice): void {
    if (!this.enabled || !this.ctx || !this.filter) return;
    this.timbre = TIMBRES[voice];
    this.filter.Q.value = this.timbre.q;
    this.filter.frequency.setTargetAtTime(this.timbre.freq, this.ctx.currentTime, 0.01);
  }

  /** The tip is moving at this speed, in screen px per ms. */
  move(speed: number): void {
    const { ctx, gain, filter, timbre } = this;
    if (!this.enabled || !ctx || !gain || !filter || !timbre || ctx.state !== 'running') return;
    const k = loudness(speed);
    gain.gain.setTargetAtTime(timbre.level * k, ctx.currentTime, 0.035);
    // A faster stroke also sounds a little brighter.
    filter.frequency.setTargetAtTime(timbre.freq * (0.85 + 0.35 * k), ctx.currentTime, 0.05);
  }

  /** The tip has lifted. */
  stop(): void {
    this.timbre = null;
    if (this.ctx && this.gain) this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
  }
}

export const inkSound = new InkSound();
