import { describe, expect, it } from 'vitest';
import { motionRuntimeVocabulary } from '../src/runtimeVocabulary.js';
import { MotionSiteDeclarationError, motionSiteVocabulary, parseMotionSites } from '../src/siteVocabulary.js';

describe('motion sites', () => {
  const sites = motionSiteVocabulary();

  it('every site names a declared runtime, or none (the project’s own code)', () => {
    const runtimes = new Set(motionRuntimeVocabulary().runtimes.map((r) => r.iri));
    for (const site of sites) if (site.runtime) expect(runtimes.has(site.runtime), site.iri).toBe(true);
    expect(sites.some((s) => !s.runtime && s.kind === 'frame-loop')).toBe(true);
  });

  it('reads a spring’s dials, its hover start and its loop', () => {
    const element = sites.find((s) => s.names.includes('motion.*'))!;
    expect(element.element).toEqual({ by: 'jsx' });
    expect(element.options).toEqual({ at: 'props' });
    const stiffness = element.dials.find((d) => d.path.join('.') === 'transition.stiffness')!;
    expect(stiffness).toMatchObject({ label: 'Stiffness', control: 'slider', min: 1, max: 1000 });
    expect(element.startWhen.find((w) => w.path[0] === 'whileHover')).toMatchObject({ starts: 'On hover' });
    expect(element.loopWhen).toEqual([{ path: ['transition', 'repeat'], value: 'Infinity' }]);
  });

  it('a tween finds its element in its first argument and its options in its last object', () => {
    const tween = sites.find((s) => s.names.includes('gsap.to'))!;
    expect(tween).toMatchObject({ element: { by: 'argument', index: 0 }, options: { at: 'last-object' }, receiver: 'gsap.timeline' });
    expect(tween.length).toEqual({ path: ['duration'], unit: 's' });
  });

  it('a frame loop never stops on its own', () => {
    expect(sites.find((s) => s.kind === 'frame-loop')!.alwaysLoops).toBe(true);
  });

  it('refuses a site with an element it cannot read', () => {
    const bad = `@prefix motion: <https://linked.cm/ont/motion/> . @prefix sh: <http://www.w3.org/ns/shacl#> .
      <urn:x> a motion:MotionSite ; sh:order 1 ; motion:siteKind "call" ; motion:siteName "x" ; motion:elementBy "nowhere" ;
        motion:starts "a"@en ; motion:ends "b"@en .`;
    expect(() => parseMotionSites({ extensions: [bad] })).toThrow(MotionSiteDeclarationError);
  });
});
