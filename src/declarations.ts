/**
 * The package's Turtle, loaded: one store over the package's own
 * declarations and whatever a host or another package adds, with every
 * earlier IRI read as the current one (`dcterms:replaces`), so a declaration
 * written with the earlier vocabulary means what it meant.
 */
import { DataFactory, Store, Writer } from 'n3';
import type { Quad, Term } from 'n3';

import { MOTION_ONTOLOGY_TTL } from '@linked.cm/motion-ont/turtle';
import { declarationStore } from './declarationCheck.js';
import { MOTION_RECORD_TTL, MOTION_RUNGS_TTL, MOTION_RUNTIMES_TTL, MOTION_SITES_TTL } from './turtle.js';

/** The package's own Turtle (plus the ontology from `@linked.cm/motion-ont`). */
export const MOTION_TURTLE: readonly string[] = Object.freeze([MOTION_ONTOLOGY_TTL, MOTION_RECORD_TTL, MOTION_RUNGS_TTL, MOTION_RUNTIMES_TTL]);

const REPLACES = 'http://purl.org/dc/terms/replaces';

let formerToCurrent: ReadonlyMap<string, string> | null = null;

/** Earlier IRI → current, from every `dcterms:replaces` the package (including sites) and ontology declare. */
export function formerDeclarationIris(): ReadonlyMap<string, string> {
  if (formerToCurrent) return formerToCurrent;
  const store = declarationStore(...MOTION_TURTLE, MOTION_SITES_TTL);
  const map = new Map<string, string>();
  for (const quad of store.getQuads(null, REPLACES, null, null)) map.set(quad.object.value, quad.subject.value);
  return (formerToCurrent = map);
}

const { namedNode, quad: makeQuad } = DataFactory;

const current = (term: Term): Term => {
  if (term.termType !== 'NamedNode') return term;
  const next = formerDeclarationIris().get(term.value);
  return next ? namedNode(next) : term;
};

/** Parse Turtle into one store, reading every earlier IRI as the current one. */
export function motionDeclarationStore(...turtles: readonly string[]): Store {
  const parsed = declarationStore(...turtles);
  const store = new Store();
  for (const q of parsed.getQuads(null, null, null, null) as Quad[]) {
    /* A former-IRI fact keeps the earlier IRI: it is what it records. */
    if (q.predicate.value === REPLACES) store.addQuad(q);
    else store.addQuad(makeQuad(current(q.subject) as never, current(q.predicate) as never, current(q.object) as never, q.graph));
  }
  return store;
}

/** Parse each text into its own store, in order, earlier IRIs read as current. */
export const motionDeclarationStores = (turtles: readonly string[]): Store[] => turtles.map((t) => motionDeclarationStore(t));

/**
 * A declaration's Turtle with every earlier IRI rewritten to the current one,
 * as N-Triples: for a host that reads a package's declarations with its own
 * store (admitting them by kind), so it reads them as the package does.
 */
export function currentMotionTurtle(turtle: string): string {
  return new Writer({ format: 'N-Triples' }).quadsToString(motionDeclarationStore(turtle).getQuads(null, null, null, null));
}
