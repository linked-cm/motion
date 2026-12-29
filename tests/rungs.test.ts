/** The ladder: the Turtle and the code agree, and the closed sets stay closed. */
import { describe, expect, it } from 'vitest';
import {
  MOTION_THRESHOLD_TESTS,
  RUNG_IDS,
  isResolvedMotion,
  motionLadder,
  motionPublishGate,
  parseMotionLadder,
  resolveMotion,
} from '../src/rungs';

const ladder = motionLadder();
const PREFIXES = `@prefix motion: <https://linked.cm/ont/motion/> .
@prefix rung: <https://linked.cm/ont/motion/rung/> .
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix ex: <https://id.studio.example/motion/> .
`;

describe('the ladder', () => {
  it('declares the three rungs the code knows, in order, with nothing refused', () => {
    expect(ladder.refusals).toEqual([]);
    expect(Object.values(ladder.rungs).sort((a, b) => a.level - b.level).map((r) => r.id)).toEqual([...RUNG_IDS]);
    expect(Object.values(ladder.rungs).map((r) => r.level).sort()).toEqual([1, 2, 3]);
  });

  it('declares the thresholds the code implements, in the same order', () => {
    expect(ladder.thresholds.map((t) => t.id)).toEqual(MOTION_THRESHOLD_TESTS.map((t) => t.id));
  });

  it('declares five trigger groups, each on a declared rung, owing a still version exactly where authored', () => {
    expect(ladder.triggers.map((t) => t.token)).toEqual(['on-appear', 'hover-press-focus', 'scroll-position', 'variant-changes', 'always-or-loop']);
    for (const t of ladder.triggers) {
      expect(ladder.rungs[t.rung]).toBeDefined();
      expect(t.owesStillVersion).toBe(t.reducedMotionSource === 'authored');
    }
    for (const id of RUNG_IDS) expect(ladder.rungs[id].owesStillVersion).toBe(ladder.rungs[id].reducedMotionSource === 'authored');
  });

  it('resolves a motion to the highest rung its floor and thresholds force, and gates it', () => {
    const thrown = resolveMotion({ id: 'm', label: 'Drag', trigger: 'hover-press-focus', gestureDriven: true }, ladder);
    if (!isResolvedMotion(thrown)) throw new Error('unresolved');
    expect(thrown.rung.id).toBe('runtime');
    expect(thrown.escalated).toBe(true);
    expect(motionPublishGate([{ id: 'm', label: 'Drag', trigger: 'hover-press-focus', gestureDriven: true }], ladder).outcome).toBe('blocked');
  });

  it('adds a package\'s sixth group, and refuses a fourth rung, an undeclared rung and a reused token', () => {
    const sixth = parseMotionLadder(`${PREFIXES}
ex:spring-drag a motion:MotionTriggerGroup ; sh:order 60 ; sh:name "Spring drag"@en ;
  motion:groupToken "pointer-spring" ; motion:floorRung rung:runtime ;
  motion:reducedMotionSource "authored" ; motion:owesStillVersion true ; motion:providedBy "@studio/physics" .`);
    expect(sixth.refusals).toEqual([]);
    expect(sixth.triggers.at(-1)).toMatchObject({ token: 'pointer-spring', rung: 'runtime', providedBy: '@studio/physics' });

    const fourth = parseMotionLadder(`${PREFIXES}
rung:webgpu a motion:MotionRung ; sh:order 4 ; sh:name "GPU"@en ; motion:runsAs "runtime · compute" ;
  motion:reducedMotionSource "authored" ; motion:owesStillVersion true .`);
    expect(fourth.refusals).toEqual([{ kind: 'rung-set-closed', subject: 'https://linked.cm/ont/motion/rung/webgpu', named: 'webgpu' }]);

    const unknown = parseMotionLadder(`${PREFIXES}
ex:swirl a motion:MotionTriggerGroup ; sh:order 70 ; sh:name "Swirl"@en ; motion:groupToken "gpu-swirl" ;
  motion:floorRung rung:webgpu ; motion:reducedMotionSource "authored" ; motion:owesStillVersion true .`);
    expect(unknown.refusals).toEqual([{ kind: 'unknown-rung', subject: 'https://id.studio.example/motion/swirl', named: 'webgpu' }]);

    const clash = parseMotionLadder(`${PREFIXES}
ex:mine a motion:MotionTriggerGroup ; sh:order 80 ; sh:name "Mine"@en ; motion:groupToken "on-appear" ;
  motion:floorRung rung:runtime ; motion:reducedMotionSource "authored" ; motion:owesStillVersion true .`);
    expect(clash.refusals).toEqual([{ kind: 'duplicate-trigger-token', subject: 'https://id.studio.example/motion/mine', named: 'on-appear' }]);
    expect(clash.triggers.find((t) => t.token === 'on-appear')?.iri).toBe('https://linked.cm/ont/motion/trigger-group/entrance');
  });

  it('reads a declaration written with the earlier Linked vocabulary as the current one', () => {
    const old = parseMotionLadder(`@prefix motion: <https://vocab.linked.cm/motion#> .
@prefix rung: <https://id.linked.cm/motion/rung/> .
@prefix sh: <http://www.w3.org/ns/shacl#> .
<https://id.studio.example/motion/old> a motion:MotionTriggerGroup ; sh:order 90 ; sh:name "Old"@en ;
  motion:groupToken "old-style" ; motion:floorRung rung:css-plus ;
  motion:reducedMotionSource "platform" ; motion:owesStillVersion false .`);
    expect(old.refusals).toEqual([]);
    expect(old.triggers.at(-1)).toMatchObject({ token: 'old-style', rung: 'css-plus' });
  });
});
