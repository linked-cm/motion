import { describe, expect, test } from 'vitest';
import { DataFactory, Parser, Store } from 'n3';
import {
  currentMotionIri,
  formerMotionIri,
  migrateMotionJson,
  migrateMotionQuads,
  migrateMotionText,
} from '../src/migration.js';
import { checkDeclarations, declarationStore } from '../src/declarationCheck.js';
import { parseMotionRuntimes, runtimesCovering } from '../src/runtimeVocabulary.js';
import { parseMotionSites } from '../src/siteVocabulary.js';
import { motionAdapter, readsCssEasing } from '../src/adapters/motion.js';
import { convertSpringReading, feelOfPhysics, physicsOfFeel } from '../src/adapters/motionSpring.js';
import { springLinearEasing, springProgress } from '../src/springSampler.js';
import { webAnimationsRuntime } from '../src/runtime.js';
import { MOTION_DECLARATION_SHAPE_NAMES, MOTION_NS } from '../src/vocabulary.js';

describe('Adversarial red-team regression locks', () => {
  test('all 18 pre-split declaration sh:NodeShape IRIs migrate and reverse cleanly', () => {
    expect(MOTION_DECLARATION_SHAPE_NAMES).toHaveLength(18);
    for (const name of MOTION_DECLARATION_SHAPE_NAMES) {
      const oldIri = `https://vocab.linked.cm/motion#${name}`;
      const newIri = `https://linked.cm/shape/motion/${name}`;
      expect(currentMotionIri(oldIri)).toBe(newIri);
      expect(formerMotionIri(newIri)).toBe(oldIri);
      expect(currentMotionIri(`${oldIri}/sub`)).toBe(`${newIri}/sub`);
    }
  });

  test('migrateMotionText rewrites whole IRIs only and never corrupts prefix-sharing tokens', () => {
    const input = JSON.stringify({
      exact: 'https://vocab.linked.cm/motion#use',
      exactLoop: 'https://id.linked.cm/motion/loop/loop',
      user: 'https://vocab.linked.cm/motion#user',
      axis2: 'https://vocab.linked.cm/motion#axis2',
      loopCustom: 'https://id.linked.cm/motion/loop/loop-custom',
      runtimePlus: 'https://id.linked.cm/motion/runtime/motion-plus',
      prose: 'Keep https://vocab.linked.cm/motion#use_case',
    });
    const out = JSON.parse(migrateMotionText(input)) as Record<string, string>;
    expect(out.exact).toBe('https://linked.cm/ont/motion/use');
    expect(out.exactLoop).toBe('https://linked.cm/ont/motion/loop/loop');
    expect(out.user).toBe('https://vocab.linked.cm/motion#user');
    expect(out.axis2).toBe('https://vocab.linked.cm/motion#axis2');
    expect(out.loopCustom).toBe('https://id.linked.cm/motion/loop/loop-custom');
    expect(out.runtimePlus).toBe('https://id.linked.cm/motion/runtime/motion-plus');
    expect(out.prose).toBe('Keep https://vocab.linked.cm/motion#use_case');
  });

  test('migrateMotionQuads preserves dcterms:replaces objects and forwards literal language/datatype', () => {
    const replaces = DataFactory.quad(
      DataFactory.namedNode('https://linked.cm/ont/motion/axis'),
      DataFactory.namedNode('http://purl.org/dc/terms/replaces'),
      DataFactory.namedNode('https://vocab.linked.cm/motion#axis'),
    );
    const predRewrite = DataFactory.quad(
      DataFactory.namedNode('https://example.org/item'),
      DataFactory.namedNode('https://vocab.linked.cm/motion#axis'),
      DataFactory.literal('time', 'en'),
    );
    let capturedLang: string | undefined;
    const res = migrateMotionQuads([replaces, predRewrite], (q, terms) => {
      capturedLang = terms.objectLanguage;
      return DataFactory.quad(
        DataFactory.namedNode(terms.subject),
        DataFactory.namedNode(terms.predicate),
        terms.objectIsLiteral ? DataFactory.literal(terms.object, terms.objectLanguage) : DataFactory.namedNode(terms.object),
        q.graph,
      );
    });
    expect(res.quads[0]!.object.value).toBe('https://vocab.linked.cm/motion#axis');
    expect(res.quads[1]!.predicate.value).toBe('https://linked.cm/ont/motion/axis');
    expect(capturedLang).toBe('en');
  });

  test('migrateMotionJson preserves own __proto__ without mutating prototype', () => {
    const parsed = JSON.parse('{"__proto__":{"polluted":1},"https://vocab.linked.cm/motion#axis":"time"}');
    const res = migrateMotionJson(parsed);
    expect(Object.prototype.hasOwnProperty.call(res.value, '__proto__')).toBe(true);
    expect((res.value as Record<string, unknown>).polluted).toBeUndefined();
    expect((res.value as Record<string, unknown>)['https://linked.cm/ont/motion/axis']).toBe('time');
  });

  test('parseMotionRuntimes rejects foreign/prototype cssRung IRIs and negative sizes', () => {
    const badProto = `
      @prefix motion: <${MOTION_NS}> .
      @prefix sh: <http://www.w3.org/ns/shacl#> .
      <https://evil.example/constructor> a motion:MotionRung ; sh:name "Evil"@en ; sh:order 99 .
      <https://evil.example/cap> a motion:MotionCapability ; sh:name "Evil"@en ; sh:order 99 ; motion:cssRung <https://evil.example/constructor> .
    `;
    expect(() => parseMotionRuntimes({ extensions: [badProto] })).toThrow(/cssRung/);

    const badSize = `
      @prefix motion: <${MOTION_NS}> .
      @prefix sh: <http://www.w3.org/ns/shacl#> .
      <https://evil.example/rt> a motion:MotionRuntime ;
        sh:name "Evil"@en ; sh:order 99 ;
        motion:bundleKb -50 ; motion:transferKb -10 ;
        motion:reducedMotionHandling "none"@en ;
        motion:licence "MIT" ;
        motion:detectPackage "evil" ;
        motion:adapterEntry "evil/adapter" .
    `;
    expect(() => parseMotionRuntimes({ extensions: [badSize] })).toThrow(/non-negative/);
    expect(runtimesCovering([], parseMotionRuntimes().runtimes).length).toBeGreaterThan(0);
  });

  test('checkDeclarations guards cyclic lists, cyclic sh:node, NaN minCount, and absent unsupported params', () => {
    const cyclicList = new Store(new Parser().parse(`
      @prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
      @prefix sh: <http://www.w3.org/ns/shacl#> .
      @prefix ex: <https://example.org/> .
      ex:S a sh:NodeShape ; sh:targetClass ex:T ; sh:in ex:L .
      ex:L rdf:first "a" ; rdf:rest ex:L .
      ex:x a ex:T .
    `));
    expect(checkDeclarations(cyclicList, cyclicList).some((v) => v.message.includes('cyclic'))).toBe(true);

    const cyclicNode = declarationStore(`
      @prefix sh: <http://www.w3.org/ns/shacl#> .
      @prefix ex: <https://example.org/> .
      ex:A a sh:NodeShape ; sh:targetClass ex:T ; sh:node ex:B .
      ex:B a sh:NodeShape ; sh:node ex:A .
      ex:x a ex:T .
    `);
    expect(() => checkDeclarations(cyclicNode, cyclicNode)).not.toThrow();

    const nanMin = declarationStore(`
      @prefix sh: <http://www.w3.org/ns/shacl#> .
      @prefix ex: <https://example.org/> .
      ex:S a sh:NodeShape ; sh:targetClass ex:T ;
        sh:property [ sh:path ex:p ; sh:minCount "abc" ] .
      ex:x a ex:T .
    `);
    expect(checkDeclarations(nanMin, nanMin).some((v) => v.message.includes('invalid sh:minCount'))).toBe(true);

    const absentClosed = declarationStore(`
      @prefix sh: <http://www.w3.org/ns/shacl#> .
      @prefix ex: <https://example.org/> .
      ex:S a sh:NodeShape ; sh:targetClass ex:T ; sh:closed true .
    `);
    expect(checkDeclarations(absentClosed, absentClosed).some((v) => v.message.includes('closed'))).toBe(true);
  });

  test('adapters validate timings/offsets, clone covers Sets, and springs reject invalid params while allowing overdamped bounce', () => {
    expect(readsCssEasing('steps(1, jump-none)')).toBe(false);
    const covers = new Set(['c1']);
    const adapter = motionAdapter({ runtime: 'https://linked.cm/ont/motion/runtime/motion', covers });
    const wa = webAnimationsRuntime({ runtime: 'https://linked.cm/ont/motion/runtime/web-animations', covers });
    covers.clear();
    const baseMotion = {
      id: 'm1',
      needs: ['c1'],
      target: { kind: 'dom' as const, selector: '.x' },
      start: { kind: 'load' as const },
      durationMs: 300,
      delayMs: 0,
      iterations: 1 as const,
      direction: 'normal' as const,
      reduced: { plays: true, keeps: [] },
      frames: [{ offset: 0, values: { opacity: '0' } }, { offset: 1, values: { opacity: '1' } }],
    };
    expect(adapter.cannotPlay(baseMotion)).toEqual([]);
    expect(wa.cannotPlay(baseMotion)).toEqual([]);
    expect(adapter.cannotPlay({ ...baseMotion, durationMs: -50, delayMs: Number.NaN, frames: [{ offset: 1.5, values: { opacity: '1' } }] }).length).toBeGreaterThanOrEqual(3);

    expect(() => springProgress({ stiffness: -10, damping: 10 }, 0.5)).toThrow(RangeError);
    expect(() => springLinearEasing({ stiffness: -10, damping: 10 }, 4)).toThrow(RangeError);
    expect(() => physicsOfFeel({ bounce: 0, visualDuration: 0 })).toThrow(RangeError);
    expect(() => feelOfPhysics({ stiffness: 100, damping: -10 })).toThrow(RangeError);
    expect(convertSpringReading({ bounce: Number.NaN, visualDuration: 0.4 }, ['stiffness', 'damping'])).toBeUndefined();
    // Positive control: overdamped spring round-trip still works
    expect(physicsOfFeel({ bounce: -0.45, visualDuration: 0.4 }).stiffness).toBeGreaterThan(0);
  });

  test('parseMotionSites rejects __proto__ optionPath and invalid dial ranges', () => {
    const badSite = `
      @prefix motion: <${MOTION_NS}> .
      @prefix sh: <http://www.w3.org/ns/shacl#> .
      <https://evil.example/site> a motion:MotionSite ;
        sh:name "Bad"@en ; sh:order 99 ;
        motion:siteKind "dom" ;
        motion:siteName "Bad" ;
        motion:optionsAt "opts" ;
        motion:dial [
          sh:name "D"@en ;
          motion:optionPath "__proto__.polluted" ;
          motion:control "slider" ;
          motion:min 10 ;
          motion:max 1 ;
          motion:step -2
        ] .
    `;
    expect(() => parseMotionSites({ extensions: [badSite] })).toThrow(/forbidden property name|min <= max|positive finite step/);
  });
});
