/**
 * The sound of a pen on paper, made on the spot. There are no audio files.
 *
 * Each tool has its own "surface": a loop of texture made once from noise, with the
 * grit of graphite, the glide of a nib or the stick-slip of rubber in it. While the tip
 * moves, that loop plays faster or slower with the tip's speed, the way paper fibres
 * pass under a real pen, then goes through the tool's own filters. A soft low-pass and a
 * gentle limiter at the end keep every tool soft.
 */

import { PENS } from '../engine/pens';

export type Voice = 'fountain' | 'fineliner' | 'pencil' | 'marker' | 'highlighter' | 'eraser';

/** How a tool's texture loop is made. */
export interface SurfaceSpec {
  /** 0–1: how much each noise sample leans on the last. Higher is darker and smoother. */
  smooth: number;
  /** Loudness of the steady friction bed. */
  bed: number;
  /** Tiny clicks per second: graphite grit, a nib catching a fibre. */
  grains: number;
  /** How long each click rings, in ms. */
  grainMs: number;
  /** Loudness of the clicks against the bed. */
  grainAmp: number;
  /** Slow unevenness of the paper, 0–1. */
  wobble: number;
  /** Rubber catching and letting go: how often (Hz) and how deep (0–1). */
  flutterHz: number;
  flutterDepth: number;
}

export interface Recipe {
  surface: SurfaceSpec;
  /** The main band of sound that is let through. */
  freq: number;
  q: number;
  /** A low, soft layer under the main band, for felt tips and rubber; 0 for none. */
  bodyFreq: number;
  bodyLevel: number;
  /** Extra brightness above 4 kHz, in dB. */
  shelf: number;
  /** Loudness at full writing speed, 0–1. */
  level: number;
  /** How fast the texture runs at rest and at full speed. */
  rate: [number, number];
  /** How quickly the sound swells and fades, in seconds. Felt tips are softer. */
  attack: number;
  release: number;
  /** Loudness of the tiny tap as the tip lands, against `level`. */
  tick: number;
}

const surface = (s: Partial<SurfaceSpec>): SurfaceSpec => ({
  smooth: 0.5,
  bed: 1,
  grains: 0,
  grainMs: 1.5,
  grainAmp: 0,
  wobble: 0.15,
  flutterHz: 0,
  flutterDepth: 0,
  ...s,
});

export const RECIPES: Record<Voice, Recipe> = {
  // Dry graphite: a thin hiss full of tiny sharp grains. The loudest and grittiest.
  pencil: {
    surface: surface({ smooth: 0.3, bed: 0.35, grains: 900, grainMs: 1.2, grainAmp: 1, wobble: 0.3 }),
    freq: 3200,
    q: 0.8,
    bodyFreq: 0,
    bodyLevel: 0,
    shelf: 4,
    level: 0.14,
    rate: [0.7, 1.5],
    attack: 0.02,
    release: 0.04,
    tick: 0.5,
  },
  // A smooth, thin nib glide with a faint scratch now and then.
  fountain: {
    surface: surface({ smooth: 0.55, grains: 40, grainMs: 2, grainAmp: 0.8, wobble: 0.15 }),
    freq: 2600,
    q: 1.4,
    bodyFreq: 0,
    bodyLevel: 0,
    shelf: 1,
    level: 0.08,
    rate: [0.7, 1.4],
    attack: 0.025,
    release: 0.045,
    tick: 0.35,
  },
  // A fine plastic tip: very soft, high and narrow. The quietest pen.
  fineliner: {
    surface: surface({ smooth: 0.4, wobble: 0.1 }),
    freq: 4000,
    q: 1.6,
    bodyFreq: 0,
    bodyLevel: 0,
    shelf: 0,
    level: 0.05,
    rate: [0.75, 1.35],
    attack: 0.03,
    release: 0.05,
    tick: 0.15,
  },
  // Wet felt: a wide, soft whoosh with some low body. Bigger tips sound fuller.
  marker: {
    surface: surface({ smooth: 0.85, wobble: 0.2 }),
    freq: 900,
    q: 0.6,
    bodyFreq: 380,
    bodyLevel: 0.5,
    shelf: -3,
    level: 0.08,
    rate: [0.6, 1.3],
    attack: 0.045,
    release: 0.07,
    tick: 0.08,
  },
  // A broad chisel of felt: airy and soft.
  highlighter: {
    surface: surface({ smooth: 0.8, wobble: 0.25 }),
    freq: 700,
    q: 0.5,
    bodyFreq: 300,
    bodyLevel: 0.3,
    shelf: -4,
    level: 0.06,
    rate: [0.6, 1.3],
    attack: 0.05,
    release: 0.08,
    tick: 0.05,
  },
  // Rubber: low, catching and letting go many times a second.
  eraser: {
    surface: surface({ smooth: 0.9, wobble: 0.2, flutterHz: 28, flutterDepth: 0.7 }),
    freq: 350,
    q: 0.7,
    bodyFreq: 160,
    bodyLevel: 0.4,
    shelf: -6,
    level: 0.1,
    rate: [0.6, 1.6],
    attack: 0.03,
    release: 0.06,
    tick: 0.1,
  },
};

/** Speed, in screen px per ms, at which a pen is as loud as it gets. */
const FULL_SPEED = 1.8;

/** How loud a pen should be at a given tip speed, 0–1. Slow strokes are quiet, not silent. */
export function loudness(speed: number): number {
  const s = Math.min(1, Math.max(0, speed) / FULL_SPEED);
  return s === 0 ? 0 : 0.12 + 0.88 * Math.pow(s, 0.8);
}

/** How fast the texture loop runs at a given tip speed. */
export function textureRate(speed: number, rate: [number, number]): number {
  const s = Math.min(1, Math.max(0, speed) / FULL_SPEED);
  return rate[0] + (rate[1] - rate[0]) * s;
}

/** Bigger tips sound a little lower; a tool at its usual size is unchanged. */
export function sizePitch(voice: Voice, size: number | undefined): number {
  if (voice === 'eraser' || !size) return 1;
  const k = Math.pow(PENS[voice].defaultSize / size, 0.2);
  return Math.min(1.15, Math.max(0.8, k));
}

/** A small seeded random source, so a surface can be made the same way twice. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Makes a tool's texture loop: a friction bed, grains on top, slow unevenness and, for
 * rubber, stick-slip. The end fades into the start so the loop has no seam. Peaks at 0.95.
 */
export function makeSurface(
  spec: SurfaceSpec,
  sampleRate: number,
  seconds: number,
  rand: () => number = Math.random,
): Float32Array {
  const len = Math.max(1, Math.round(sampleRate * seconds));
  const fade = Math.min(Math.round(sampleRate * 0.02), Math.floor(len / 2));
  const raw = new Float32Array(len + fade);

  let bed = 0;
  let grain = 0;
  let grainAmp = 0;
  const grainDecay = Math.exp(-1 / Math.max(1, (spec.grainMs / 1000) * sampleRate));
  const grainChance = spec.grains / sampleRate;
  // Slow paper unevenness and the rubber's catch, both as smoothed random walks.
  let wob = 0;
  const wobK = 1 - Math.exp(-(2 * Math.PI * 6) / sampleRate);
  let wobTarget = 0;
  let flutter = 1;
  let flutterTarget = 1;
  const flutterK = 1 - Math.exp(-(2 * Math.PI * Math.max(1, spec.flutterHz) * 3) / sampleRate);
  const flutterEvery = spec.flutterHz > 0 ? sampleRate / spec.flutterHz : Infinity;
  let nextFlutter = 0;

  for (let i = 0; i < raw.length; i++) {
    const white = rand() * 2 - 1;
    bed = bed * spec.smooth + white * (1 - spec.smooth);

    if (grainChance > 0 && rand() < grainChance) {
      grainAmp = spec.grainAmp * (0.3 + 0.7 * rand() * rand());
      grain = 1;
    }
    const g = grain * grainAmp * (rand() * 2 - 1);
    grain *= grainDecay;

    if (rand() < 12 / sampleRate) wobTarget = rand() * 2 - 1;
    wob += (wobTarget - wob) * wobK;

    if (i >= nextFlutter) {
      flutterTarget = 1 - spec.flutterDepth * rand();
      nextFlutter = i + flutterEvery * (0.6 + 0.8 * rand());
    }
    flutter += (flutterTarget - flutter) * flutterK;

    raw[i] = (bed * spec.bed + g) * (1 + spec.wobble * wob) * flutter;
  }

  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) out[i] = raw[i];
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    out[i] = raw[i] * k + raw[len + i] * (1 - k);
  }

  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(out[i]));
  if (peak > 0) for (let i = 0; i < len; i++) out[i] *= 0.95 / peak;
  return out;
}

/** What is playing for the stroke under way. */
interface Stroke {
  voice: Voice;
  recipe: Recipe;
  pitch: number;
  source: AudioBufferSourceNode;
  band: BiquadFilterNode;
  gain: GainNode;
  /** The tip's speed, smoothed so jittery touch samples don't make the sound warble. */
  speed: number;
}

class InkSound {
  private enabled = true;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private surfaces = new Map<Voice, AudioBuffer>();
  private tap: AudioBuffer | null = null;
  private stroke: Stroke | null = null;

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

    // Every tool ends here: a soft top so nothing hisses, then a gentle limiter.
    const master = ctx.createGain();
    const soften = ctx.createBiquadFilter();
    soften.type = 'lowpass';
    soften.frequency.value = 7000;
    soften.Q.value = 0.5;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -24;
    limit.knee.value = 12;
    limit.ratio.value = 4;
    limit.attack.value = 0.003;
    limit.release.value = 0.15;
    master.connect(soften).connect(limit).connect(ctx.destination);

    // The tap as a tip lands: a few ms of fading noise.
    const tapLen = Math.round(ctx.sampleRate * 0.018);
    const tap = ctx.createBuffer(1, tapLen, ctx.sampleRate);
    const t = tap.getChannelData(0);
    for (let i = 0; i < tapLen; i++) t[i] = (Math.random() * 2 - 1) * Math.exp(-i / (tapLen / 6));

    this.ctx = ctx;
    this.master = master;
    this.tap = tap;
  }

  private surfaceFor(voice: Voice): AudioBuffer {
    let buffer = this.surfaces.get(voice);
    if (!buffer) {
      const ctx = this.ctx!;
      const data = makeSurface(RECIPES[voice].surface, ctx.sampleRate, 2);
      buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buffer.getChannelData(0).set(data);
      this.surfaces.set(voice, buffer);
    }
    return buffer;
  }

  /** The tip has touched down with this tool, at this tip size if it is a pen. */
  start(voice: Voice, size?: number): void {
    const { ctx, master } = this;
    if (!this.enabled || !ctx || !master || ctx.state !== 'running') return;
    this.stop();
    const recipe = RECIPES[voice];
    const pitch = sizePitch(voice, size);
    const now = ctx.currentTime;

    const source = ctx.createBufferSource();
    const buffer = this.surfaceFor(voice);
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = recipe.rate[0];

    // Take out rumble under the band, then let the band through.
    const low = ctx.createBiquadFilter();
    low.type = 'highpass';
    low.frequency.value = Math.max(60, (recipe.freq * pitch) / 4);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = recipe.freq * pitch * 0.85;
    band.Q.value = recipe.q;
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highshelf';
    shelf.frequency.value = 4000;
    shelf.gain.value = recipe.shelf;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(low).connect(band).connect(shelf).connect(gain);

    if (recipe.bodyLevel > 0) {
      const body = ctx.createBiquadFilter();
      body.type = 'lowpass';
      body.frequency.value = recipe.bodyFreq * pitch;
      body.Q.value = 0.7;
      const bodyGain = ctx.createGain();
      bodyGain.gain.value = recipe.bodyLevel;
      source.connect(body).connect(bodyGain).connect(gain);
    }
    gain.connect(master);
    // Start somewhere new in the loop each time, so no two strokes sound the same.
    source.start(now, Math.random() * buffer.duration);
    source.onended = () => gain.disconnect();

    if (this.tap && recipe.tick > 0) {
      const tap = ctx.createBufferSource();
      tap.buffer = this.tap;
      tap.playbackRate.value = 0.8 + 0.4 * Math.random();
      const tone = ctx.createBiquadFilter();
      tone.type = 'bandpass';
      tone.frequency.value = recipe.freq * pitch * 1.3;
      tone.Q.value = 0.9;
      const tapGain = ctx.createGain();
      tapGain.gain.value = recipe.level * recipe.tick;
      tap.connect(tone).connect(tapGain).connect(master);
      tap.onended = () => tapGain.disconnect();
      tap.start(now);
    }

    this.stroke = { voice, recipe, pitch, source, band, gain, speed: 0 };
  }

  /** The tip is moving at this speed, in screen px per ms. */
  move(speed: number): void {
    const { ctx, stroke } = this;
    if (!this.enabled || !ctx || !stroke || ctx.state !== 'running') return;
    const { recipe, pitch } = stroke;
    stroke.speed += (Math.max(0, speed) - stroke.speed) * 0.35;
    const k = loudness(stroke.speed);
    const now = ctx.currentTime;
    const target = recipe.level * k;
    const rising = target > stroke.gain.gain.value;
    stroke.gain.gain.setTargetAtTime(target, now, rising ? recipe.attack : recipe.release);
    // A faster stroke runs the grain past faster and sounds a little brighter.
    stroke.source.playbackRate.setTargetAtTime(textureRate(stroke.speed, recipe.rate), now, 0.05);
    stroke.band.frequency.setTargetAtTime(recipe.freq * pitch * (0.85 + 0.3 * k), now, 0.06);
  }

  /** The tip has lifted. */
  stop(): void {
    const { ctx, stroke } = this;
    this.stroke = null;
    if (!ctx || !stroke) return;
    const now = ctx.currentTime;
    stroke.gain.gain.setTargetAtTime(0, now, stroke.recipe.release);
    try {
      stroke.source.stop(now + stroke.recipe.release * 8);
    } catch {
      // Already stopped.
    }
  }
}

export const inkSound = new InkSound();
