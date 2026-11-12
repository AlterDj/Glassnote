/**
 * Collects the points of a stroke while it is being drawn.
 *
 * A capacitive stylus reports no pressure, so pressure is derived from how fast
 * the tip moves across the glass: slow = heavy, fast = light. Speed is measured
 * in screen px per ms using event timestamps, which keeps the result the same at
 * any zoom level and any touch sampling rate.
 */

export interface InkTuning {
  /** Speed (screen px / ms) at which the line reaches its thinnest. */
  vRef: number;
  /** Time constant (ms) of the pressure smoothing. */
  tauMs: number;
  minPressure: number;
  maxPressure: number;
  /** Samples closer than this (screen px) to the previous one are dropped. */
  minDistPx: number;
}

export const DEFAULT_INK_TUNING: InkTuning = {
  vRef: 1.6,
  tauMs: 60,
  minPressure: 0.12,
  maxPressure: 0.9,
  minDistPx: 0.6,
};

const round2 = (v: number) => Math.round(v * 100) / 100;
const round3 = (v: number) => Math.round(v * 1000) / 1000;

export class StrokeBuilder {
  /** Flat [x, y, pressure, …] in world units. */
  readonly points: number[] = [];

  private lastX = 0;
  private lastY = 0;
  private lastT = 0;
  private pressure = 0.5;

  constructor(
    private zoom: number,
    private tuning: InkTuning = DEFAULT_INK_TUNING,
  ) {}

  get count(): number {
    return this.points.length / 3;
  }

  /** Returns true when the sample was kept. */
  add(wx: number, wy: number, t: number, realPressure?: number): boolean {
    const tn = this.tuning;

    if (this.points.length === 0) {
      this.pressure = realPressure ?? 0.5;
      this.push(wx, wy, t);
      return true;
    }

    const distPx = Math.hypot(wx - this.lastX, wy - this.lastY) * this.zoom;
    if (distPx < tn.minDistPx) return false;

    if (realPressure !== undefined) {
      this.pressure = realPressure;
    } else {
      const dt = t - this.lastT;
      if (dt > 0) {
        const speed = distPx / dt;
        const target =
          tn.maxPressure - (tn.maxPressure - tn.minPressure) * Math.min(1, speed / tn.vRef);
        const alpha = 1 - Math.exp(-dt / tn.tauMs);
        this.pressure += (target - this.pressure) * alpha;
      }
    }

    this.push(wx, wy, t);
    return true;
  }

  private push(wx: number, wy: number, t: number): void {
    this.points.push(round2(wx), round2(wy), round3(this.pressure));
    this.lastX = wx;
    this.lastY = wy;
    this.lastT = t;
  }
}
