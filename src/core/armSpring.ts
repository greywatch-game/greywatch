/**
 * armSpring.ts — One axis of a weapon held in two arms: a mass on a damped
 * spring, followed exactly.
 * Owns: a displacement and its velocity, and nothing about what they mean.
 * Invariants: **stepped in closed form at any `dt`** — a spring this soft run
 * by an Euler step overshoots by an amount that depends on the display, and the
 * overshoot is the whole of what is being drawn. A frame's target is held
 * through the frame.
 * Never: allocates, or reads `CONFIG`; the rate and the damping are the
 * caller's, and may change from one frame to the next.
 */
export class ArmSpring {
  /** How far out it is, and how fast it is going (per second). */
  x = 0;
  v = 0;

  /**
   * `dt` seconds toward `target`. `rate` is the undamped spring's (rad/s) and
   * `damping` its ratio: 1 arrives without passing, less swings by and comes
   * back. Above 1 is taken as 1.
   */
  step(dt: number, target: number, rate: number, damping: number): void {
    const y = this.x - target;
    const v = this.v;
    const fade = Math.exp(-Math.min(damping, 1) * rate * dt);
    if (damping > 0.999) {
      const b = v + rate * y;
      this.x = target + fade * (y + b * dt);
      this.v = fade * (v - rate * b * dt);
      return;
    }
    const own = rate * Math.sqrt(1 - damping * damping);
    const c = Math.cos(own * dt);
    const s = Math.sin(own * dt) / own;
    const drag = damping * rate;
    this.x = target + fade * (y * c + (v + drag * y) * s);
    this.v = fade * (v * c - (rate * rate * y + drag * v) * s);
  }

  reset(): void {
    this.x = 0;
    this.v = 0;
  }
}
