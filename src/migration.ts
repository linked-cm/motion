/**
 * Earlier IRIs, read and rewritten (`@linked.cm/motion/migration`).
 *
 * The record's vocabulary, its loops and reduced behaviours, and the record
 * shapes' node shapes were published under earlier IRIs. A saved record, a
 * draft's operations, or a project's stored shapes may still name them.
 * Readers accept both (`currentMotionIri`); a migration rewrites them to the
 * current IRIs and loses nothing: every node, value, key, child and quad is
 * kept, and only an IRI that is an earlier one changes. The mapping is one to
 * one, so a migrated value can be told from an unmigrated one, and
 * `formerMotionIri` gives the way back.
 *
 * Imports only `./vocabulary.js`, so a caller that cannot load Turtle (a
 * bundler, a test runner) can migrate a record.
 */
import { FORMER_LINKED_DECLARATION_IRIS, MOTION_DECLARATION_SHAPE_NAMES, MOTION_SHAPE_IRIS } from './vocabulary.js';

const CURRENT_TO_FORMER: ReadonlyMap<string, string> = new Map([...FORMER_LINKED_DECLARATION_IRIS].map(([from, to]) => [to, from]));

/* A node shape's property shapes and generated shapes sit under its IRI
   (`<node shape>/<label>`), so a stored shape moves by prefix when it has an earlier IRI. */
const SHAPE_PREFIXES: readonly (readonly [string, string])[] = [
  ...Object.values(MOTION_SHAPE_IRIS),
  ...MOTION_DECLARATION_SHAPE_NAMES.map((name) => `https://linked.cm/shape/motion/${name}`),
].flatMap((to) => {
  const from = CURRENT_TO_FORMER.get(to);
  return from ? ([[from, to]] as const) : [];
});

/** The current IRI for `iri`: itself, unless it is an earlier one. */
export function currentMotionIri(iri: string): string {
  const exact = FORMER_LINKED_DECLARATION_IRIS.get(iri);
  if (exact) return exact;
  for (const [from, to] of SHAPE_PREFIXES) if (iri.startsWith(`${from}/`)) return `${to}${iri.slice(from.length)}`;
  return iri;
}

/** The earlier IRI a current one was published under: the migration's way back. */
export function formerMotionIri(iri: string): string {
  const exact = CURRENT_TO_FORMER.get(iri);
  if (exact) return exact;
  for (const [from, to] of SHAPE_PREFIXES) if (iri.startsWith(`${to}/`)) return `${from}${iri.slice(to.length)}`;
  return iri;
}

/** Does `iri` name an earlier IRI? */
export const isFormerMotionIri = (iri: string): boolean => currentMotionIri(iri) !== iri;

export class MotionMigrationError extends Error {}

type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };

function rewriteJson(value: Json, map: (iri: string) => string, at: string, counter: { rewrites: number }): Json {
  if (typeof value === 'string') {
    const next = map(value);
    if (next !== value) counter.rewrites += 1;
    return next;
  }
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item, i) => rewriteJson(item as Json, map, `${at}[${i}]`, counter));
  const out: Record<string, Json> = {};
  for (const [key, item] of Object.entries(value as Record<string, Json>)) {
    const next = map(key);
    if (next !== key) counter.rewrites += 1;
    /* Two keys meeting under one IRI would drop one value: refuse instead. */
    if (Object.prototype.hasOwnProperty.call(out, next))
      throw new MotionMigrationError(`${at}: "${key}" and "${next}" both hold a value; migrating would lose one`);
    /* defineProperty preserves own "__proto__" keys without mutating [[Prototype]]. */
    Object.defineProperty(out, next, {
      value: rewriteJson(item, map, `${at}.${next}`, counter),
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
  return out;
}

/**
 * Migrate any JSON a record lives in — a saved document, a draft's
 * operations (their paths, before and after values), a snapshot — to the
 * current IRIs. Object keys and string values that are earlier IRIs are
 * rewritten; nothing else changes, and nothing is dropped (a key that would
 * collide with one already there is refused).
 */
export function migrateMotionJson<T>(value: T): { readonly value: T; readonly rewrites: number } {
  const counter = { rewrites: 0 };
  const next = rewriteJson(value as Json, currentMotionIri, '$', counter) as T;
  return { value: counter.rewrites ? next : value, rewrites: counter.rewrites };
}

/** The way back: the same JSON with the earlier IRIs. For round-trip proofs. */
export function formerMotionJson<T>(value: T): T {
  return rewriteJson(value as Json, formerMotionIri, '$', { rewrites: 0 }) as T;
}

const DCTERMS_REPLACES = 'http://purl.org/dc/terms/replaces';

/** A quad's term, as RDF/JS has it. */
export interface MotionQuadTerm {
  readonly termType: string;
  readonly value: string;
  readonly language?: string;
  readonly datatype?: { readonly value: string };
}

/** A quad, as RDF/JS has it. */
export interface MotionQuad {
  readonly subject: MotionQuadTerm;
  readonly predicate: MotionQuadTerm;
  readonly object: MotionQuadTerm;
  readonly graph: MotionQuadTerm;
}

/**
 * Migrate quads (a project's stored shapes, a record's RDF mirror): every
 * named node that is an earlier IRI becomes the current one, and a literal
 * that holds an earlier IRI (a record kept as JSON text) has it rewritten.
 * Provenance objects of `dcterms:replaces` are kept verbatim.
 * `rebuild` makes a quad from the rewritten terms, so any RDF/JS factory
 * works. Returns every quad, changed or not: nothing is dropped.
 */
export function migrateMotionQuads<Q extends MotionQuad>(
  quads: readonly Q[],
  rebuild: (
    quad: Q,
    terms: {
      subject: string;
      predicate: string;
      object: string;
      graph: string;
      objectIsLiteral: boolean;
      objectLanguage?: string;
      objectDatatype?: string;
    }
  ) => Q
): { readonly quads: readonly Q[]; readonly rewritten: number } {
  let rewritten = 0;
  const out = quads.map((quad) => {
    const named = (t: MotionQuadTerm) => (t.termType === 'NamedNode' ? currentMotionIri(t.value) : t.value);
    const literal = quad.object.termType === 'Literal';
    const isReplaces = quad.predicate.value === DCTERMS_REPLACES;
    const object = isReplaces ? quad.object.value : literal ? migrateMotionText(quad.object.value) : named(quad.object);
    const terms = {
      subject: named(quad.subject),
      predicate: named(quad.predicate),
      object,
      graph: named(quad.graph),
      objectIsLiteral: literal,
      ...(literal && quad.object.language ? { objectLanguage: quad.object.language } : {}),
      ...(literal && quad.object.datatype?.value ? { objectDatatype: quad.object.datatype.value } : {}),
    };
    const same =
      terms.subject === quad.subject.value &&
      terms.predicate === quad.predicate.value &&
      terms.object === quad.object.value &&
      terms.graph === quad.graph.value;
    if (same) return quad;
    rewritten += 1;
    return rebuild(quad, terms);
  });
  return { quads: out, rewritten };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Rewrite every earlier IRI that appears whole inside a text (a JSON literal). */
export function migrateMotionText(text: string): string {
  let out = text;
  for (const { re, to } of TEXT_REWRITES) out = out.replace(re, to);
  return out;
}

/* Longest first with whole-token boundaries so `#use` never corrupts `#user`, `#axis2`, or `/loop/loop-custom`. */
const TEXT_REWRITES = [...FORMER_LINKED_DECLARATION_IRIS]
  .map(([from, to]) => ({
    from,
    re: new RegExp(`(?<![A-Za-z0-9._~:/#-])${escapeRe(from)}(?![A-Za-z0-9._~:/#?-])`, 'g'),
    to,
  }))
  .sort((a, b) => b.from.length - a.from.length || a.from.localeCompare(b.from));

/**
 * The rewrites as data, for a store that migrates itself (a SPARQL update):
 * each earlier IRI and its current one, and whether the earlier one moves
 * with everything under it (`prefix`: a node shape's property shapes).
 */
export function motionIriRewrites(): readonly { readonly from: string; readonly to: string; readonly prefix: boolean }[] {
  return [
    ...[...FORMER_LINKED_DECLARATION_IRIS].map(([from, to]) => ({ from, to, prefix: false })),
    ...SHAPE_PREFIXES.map(([from, to]) => ({ from: `${from}/`, to: `${to}/`, prefix: true })),
  ];
}
