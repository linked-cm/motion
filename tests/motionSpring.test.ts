import { describe, expect, it } from 'vitest';
import { feelOfPhysics, physicsOfBounceDuration, physicsOfFeel } from '../src/adapters/motionSpring';

describe("Motion's spring, read two ways", () => {
  it('bounce + visual duration resolve to the physics Motion uses', () => {
    const p = physicsOfFeel({ bounce: 0.25, visualDuration: 0.3 });
    expect(p.stiffness).toBeCloseTo(((2 * Math.PI) / 0.36) ** 2, 6);
    expect(p.damping).toBeCloseTo(2 * 0.75 * Math.sqrt(p.stiffness), 6);
  });

  it('physics → feel → physics is the same spring, mass folded in', () => {
    for (const spring of [
      { stiffness: 170, damping: 18, mass: 0.8 },
      { stiffness: 300, damping: 10 },
      { stiffness: 120, damping: 40 },
    ]) {
      const back = physicsOfFeel(feelOfPhysics(spring));
      const mass = spring.mass ?? 1;
      expect(back.stiffness).toBeCloseTo(spring.stiffness / mass, 4);
      expect(back.damping / (2 * Math.sqrt(back.stiffness))).toBeCloseTo(spring.damping / (2 * Math.sqrt(spring.stiffness * mass)), 6);
    }
  });

  it('a duration without a visual duration is solved numerically, and settles within it', () => {
    const p = physicsOfBounceDuration({ bounce: 0.25, duration: 0.8 });
    expect(p.stiffness).toBeGreaterThan(0);
    const ratio = p.damping / (2 * Math.sqrt(p.stiffness));
    expect(ratio).toBeCloseTo(0.75, 6);
  });
});
