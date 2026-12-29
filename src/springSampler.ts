/**
 * One spring. Every place that turns a stiffness and a damping into motion
 * reads this one function — a page's keyframes, a feel's `linear()` easing,
 * a record's spring defaults, an editor's curves — so a spring set anywhere
 * moves every surface the same way.
 *
 * A damped harmonic oscillator released from rest, one second long in its
 * own time: `t` runs 0…1 over the motion, whatever its real duration.
 *
 * Pure.
 */

export interface SpringParameters {
  readonly stiffness: number;
  readonly damping: number;
  /** Absent: 1. */
  readonly mass?: number;
}

/** How far along a spring is at `t` (0…1): 0 at rest, 1 settled; it may overshoot. */
export function springProgress(spring: SpringParameters, t: number): number {
  if (!Number.isFinite(spring.stiffness) || spring.stiffness <= 0) {
    throw new RangeError(`spring stiffness must be a positive finite number (got ${spring.stiffness})`);
  }
  if (!Number.isFinite(spring.damping) || spring.damping < 0) {
    throw new RangeError(`spring damping must be a non-negative finite number (got ${spring.damping})`);
  }
  const rawMass = spring.mass ?? 1;
  if (!Number.isFinite(rawMass) || rawMass <= 0) {
    throw new RangeError(`spring mass must be a positive finite number (got ${rawMass})`);
  }
  if (!Number.isFinite(t)) {
    throw new RangeError(`spring time t must be finite (got ${t})`);
  }
  const mass = Math.max(rawMass, 0.0001);
  const omega0 = Math.sqrt(spring.stiffness / mass);
  const zeta = spring.damping / (2 * Math.sqrt(spring.stiffness * mass));
  const omegaD = omega0 * Math.sqrt(Math.max(0, 1 - zeta * zeta));
  return zeta < 1
    ? 1 -
        Math.exp(-zeta * omega0 * t) *
          (Math.cos(omegaD * t) + ((zeta * omega0) / Math.max(omegaD, 0.0001)) * Math.sin(omegaD * t))
    : 1 - Math.exp(-omega0 * t);
}

/** `samples + 1` points of a spring, the last one landed exactly. */
export function springSamples(spring: SpringParameters, samples: number): readonly number[] {
  if (!Number.isInteger(samples) || samples < 1) {
    throw new RangeError(`spring sample count must be a positive integer (got ${samples})`);
  }
  return Array.from({ length: samples + 1 }, (_, index) =>
    index === samples ? 1 : springProgress(spring, index / samples)
  );
}

/** How many points a spring's `linear()` easing is written with. */
const LINEAR_SAMPLES = 32;

/**
 * The spring as a CSS `linear()` easing — evenly spaced stops, three places.
 * What a feel that IS a spring runs where the browser has `linear()`.
 */
export function springLinearEasing(spring: SpringParameters, samples = LINEAR_SAMPLES): string {
  const stops = springSamples(spring, samples).map((value) => String(Number(value.toFixed(3))));
  return `linear(${stops.join(', ')})`;
}
