/**
 * `src/vocabulary.ts` agrees with `@linked.cm/motion-ont` and `ontologies/*.ttl`:
 * - every `motion:` class, property, and `recordField` used in `ontologies/*.ttl`
 *   exists in `@linked.cm/motion-ont` with both a label and a plain definition;
 * - all 18 declaration node shapes live under `https://linked.cm/shape/motion/`,
 *   never under `https://linked.cm/ont/motion/`;
 * - `FORMER_LINKED_DECLARATION_IRIS` covers 100% of `dcterms:replaces` triples
 *   across `@linked.cm/motion-ont` and `@linked.cm/motion`.
 */
import { describe, expect, it } from 'vitest';
import { MOTION_ONTOLOGY_TTL } from '@linked.cm/motion-ont/turtle';
import { declarationStore } from '../src/declarationCheck';
import { MOTION_RECORD_TTL, MOTION_RUNGS_TTL, MOTION_RUNTIMES_TTL, MOTION_SITES_TTL } from '../src/turtle';
import * as v from '../src/vocabulary';
import { motionRecordLists } from '../src/recordTokens';
import { MOTION_SHAPES } from '../src/recordShapes';

const ontStore = declarationStore(MOTION_ONTOLOGY_TTL);
const declStore = declarationStore(MOTION_RECORD_TTL, MOTION_RUNGS_TTL, MOTION_RUNTIMES_TTL, MOTION_SITES_TTL);
const fullStore = declarationStore(MOTION_ONTOLOGY_TTL, MOTION_RECORD_TTL, MOTION_RUNGS_TTL, MOTION_RUNTIMES_TTL, MOTION_SITES_TTL);
const REPLACES = 'http://purl.org/dc/terms/replaces';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const SH = 'http://www.w3.org/ns/shacl#';
const SHAPE_NS = 'https://linked.cm/shape/motion/';
const formerFacts = new Map<string, string>(fullStore.getQuads(null, REPLACES, null, null).map((q) => [q.object.value, q.subject.value]));

describe('the vocabulary constants agree with the ontology and Turtle', () => {
  it('defines every motion: class, property, and recordField used in ontologies/*.ttl in @linked.cm/motion-ont with label and definition', () => {
    const defined = new Set([
      ...ontStore.getSubjects(`${RDF}type`, `${RDFS}Class`, null),
      ...ontStore.getSubjects(`${RDF}type`, `${RDF}Property`, null),
    ].map((t) => t.value));
    const used = new Set<string>();
    for (const q of declStore.getQuads(null, null, null, null)) {
      if (q.predicate.value === `${RDF}type` && q.object.value.startsWith(v.MOTION_NS)) used.add(q.object.value);
      if ((q.predicate.value === `${SH}targetClass` || q.predicate.value === `${SH}class` || q.predicate.value === `${SH}path` || q.predicate.value === `${v.MOTION_NS}recordField`) && q.object.value.startsWith(v.MOTION_NS)) {
        used.add(q.object.value);
      }
      if (q.predicate.value.startsWith(v.MOTION_NS)) used.add(q.predicate.value);
    }
    expect(used.size).toBeGreaterThan(80);
    for (const iri of used) {
      expect(defined.has(iri), `missing in @linked.cm/motion-ont: ${iri}`).toBe(true);
      expect(ontStore.getObjects(iri, `${RDFS}label`, null).length, `missing label: ${iri}`).toBeGreaterThanOrEqual(1);
      expect(ontStore.getObjects(iri, `${RDFS}comment`, null).length, `missing definition: ${iri}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('places every declaration sh:NodeShape under https://linked.cm/shape/motion/', () => {
    const shapes = declStore.getSubjects(`${RDF}type`, `${SH}NodeShape`, null).map((s) => s.value);
    expect(shapes).toHaveLength(18);
    for (const iri of shapes) {
      expect(iri.startsWith(SHAPE_NS), `shape under wrong namespace: ${iri}`).toBe(true);
    }
  });

  it('covers 100% of dcterms:replaces triples in FORMER_LINKED_DECLARATION_IRIS and record subset in FORMER_RECORD_IRIS', () => {
    expect(new Map(v.FORMER_LINKED_DECLARATION_IRIS)).toEqual(formerFacts);
    for (const [from, to] of v.FORMER_RECORD_IRIS) expect(formerFacts.get(from), from).toBe(to);
  });

  it('names the loops and reduced behaviours the record lists hold', () => {
    expect(Object.values(v.MOTION_LOOPS).sort()).toEqual(motionRecordLists().loops.map((l) => l.iri).sort());
    expect(Object.values(v.MOTION_REDUCED).sort()).toEqual(motionRecordLists().reducedBehaviours.map((r) => r.iri).sort());
  });

  it('names the node-shape IRIs the shapes register under', () => {
    expect(MOTION_SHAPES.map((s) => (s as unknown as { shape: { id: string } }).shape.id).sort()).toEqual(
      Object.values(v.MOTION_SHAPE_IRIS).sort(),
    );
    for (const shape of MOTION_SHAPES) expect((shape as unknown as { targetClass: { id: string } }).targetClass.id.startsWith(v.MOTION_NS)).toBe(true);
  });
});
