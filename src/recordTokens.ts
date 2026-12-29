/**
 * The motion record's closed lists, read from `ontologies/motion-record.ttl`:
 * the tokens five record fields store (the record shapes' `sh:in`), and the
 * loops and reduced behaviours `motion:loop` and `motion:reduced` name by IRI.
 */
import type { Term } from 'n3';

import { checkDeclarations } from './declarationCheck.js';
import { motionDeclarationStore } from './declarations.js';
import { MOTION_ONTOLOGY_TTL } from '@linked.cm/motion-ont/turtle';
import { MOTION_RECORD_TTL } from './turtle.js';
import * as motion from './vocabulary.js';

const MOTION = motion.MOTION_NS;
const SH = 'http://www.w3.org/ns/shacl#';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';

/** The tokens the record may hold, per field — its `sh:in` lists, in declared order. */
export interface MotionRecordTokens {
  readonly triggers: readonly string[];
  readonly axes: readonly string[];
  readonly interpolations: readonly string[];
  readonly tweenRoles: readonly string[];
  readonly provenance: readonly string[];
}

/** A loop a record's `motion:loop` names. */
export interface MotionLoopFacts {
  readonly iri: string;
  readonly order: number;
  /** `infinite`, or a count. */
  readonly iterationCount: string;
  readonly direction: 'normal' | 'alternate' | 'reverse' | 'alternate-reverse';
}

/** A reduced behaviour a record's `motion:reduced` names. */
export interface ReducedMotionFacts {
  readonly iri: string;
  readonly order: number;
  /** Only with a signature (`motion:reducedSignature`): Suppress. */
  readonly requiresSignature: boolean;
}

export interface MotionRecordLists extends MotionRecordTokens {
  readonly loops: readonly MotionLoopFacts[];
  readonly reducedBehaviours: readonly ReducedMotionFacts[];
  /** Tokens a host need not give meaning to (`motion:hostMayOmit`): added after hosts were written. */
  readonly hostMayOmit: readonly string[];
}

/** The trigger detail's closed lists (`motion-record.ttl`), in declared order. */
export interface TriggerDetailTokens {
  /** How a combination's members combine: any, all, none, sequence. */
  readonly combines: readonly string[];
  /** Whose event: self, parent, page, node. */
  readonly listenTo: readonly string[];
  /** What starting does: play, reverse, toggle, restart, seek, pause. */
  readonly actions: readonly string[];
}

export class MotionRecordTokenError extends Error {}

const FIELDS: Readonly<Record<keyof MotionRecordTokens, string>> = {
  triggers: motion.trigger.id,
  axes: motion.axis.id,
  interpolations: motion.interpolation.id,
  tweenRoles: motion.tweenPreset.id,
  provenance: motion.provenance.id,
};

export function parseMotionRecordLists(): MotionRecordLists {
  const store = motionDeclarationStore(MOTION_ONTOLOGY_TTL, MOTION_RECORD_TTL);
  const reasons = checkDeclarations(store, store).map((p) => `${p.focus} ${p.message}`);
  const one = (subject: Term, predicate: string) => store.getObjects(subject as never, predicate, null)[0]?.value;
  const members = (cls: string) => store.getSubjects(`${RDF}type`, `${MOTION}${cls}`, null);
  const order = (t: Term) => Number(one(t, `${SH}order`) ?? 0);
  const byOrder = <T extends { readonly order: number; readonly iri: string }>(items: T[]): readonly T[] =>
    Object.freeze(items.sort((a, b) => a.order - b.order || a.iri.localeCompare(b.iri)));
  const tokens = members('MotionRecordToken').map((t) => ({
    field: one(t, `${MOTION}recordField`) ?? '',
    token: one(t, `${MOTION}recordToken`) ?? '',
    order: order(t),
    hostMayOmit: one(t, `${MOTION}hostMayOmit`) === 'true',
  }));
  const listOf = (field: string): readonly string[] => {
    const list = tokens.filter((t) => t.field === field).sort((a, b) => a.order - b.order || a.token.localeCompare(b.token));
    const seen = new Set<string>();
    for (const { token } of list) {
      if (seen.has(token)) reasons.push(`<${field}> lists "${token}" twice`);
      seen.add(token);
    }
    if (!list.length) reasons.push(`<${field}> lists no token`);
    return Object.freeze(list.map((t) => t.token));
  };
  const loops = byOrder<MotionLoopFacts>(
    members('MotionLoop').map((l): MotionLoopFacts => {
      const iterationCount = one(l, `${MOTION}iterationCount`) ?? '';
      if (!/^(?:infinite|[1-9][0-9]*)$/.test(iterationCount))
        reasons.push(`${l.value} motion:iterationCount is not infinite or a count`);
      return { iri: l.value, order: order(l), iterationCount, direction: one(l, `${MOTION}direction`) as MotionLoopFacts['direction'] };
    })
  );
  const reducedBehaviours = byOrder<ReducedMotionFacts>(
    members('ReducedMotionBehaviour').map(
      (r): ReducedMotionFacts => ({ iri: r.value, order: order(r), requiresSignature: one(r, `${MOTION}requiresSignature`) === 'true' })
    )
  );
  const read = Object.freeze({
    triggers: listOf(FIELDS.triggers),
    axes: listOf(FIELDS.axes),
    interpolations: listOf(FIELDS.interpolations),
    tweenRoles: listOf(FIELDS.tweenRoles),
    provenance: listOf(FIELDS.provenance),
    loops,
    reducedBehaviours,
    hostMayOmit: Object.freeze(tokens.filter((t) => t.hostMayOmit).map((t) => `${t.field} ${t.token}`)),
  });
  if (!loops.length) reasons.push('no motion:MotionLoop is declared');
  if (!reducedBehaviours.length) reasons.push('no motion:ReducedMotionBehaviour is declared');
  if (reasons.length) throw new MotionRecordTokenError(`motion-record.ttl: ${reasons.join('; ')}`);
  return read;
}

let recordLists: MotionRecordLists | null = null;

/** The record's closed lists, read once. */
export const motionRecordLists = (): MotionRecordLists => (recordLists ??= parseMotionRecordLists());

/** The record's closed token lists, read once. */
export const motionRecordTokenLists = (): MotionRecordTokens => motionRecordLists();

/**
 * Where a host's own declarations disagree with the record's lists: a token
 * the host declares that the record cannot hold, or one the record holds
 * that the host gives no meaning. Empty: they agree.
 */
export function recordTokenDisagreements(
  host: MotionRecordTokens,
  record: MotionRecordTokens & { readonly hostMayOmit?: readonly string[] } = motionRecordLists()
): readonly string[] {
  const out: string[] = [];
  for (const key of Object.keys(FIELDS) as (keyof MotionRecordTokens)[]) {
    const ours = new Set(record[key]);
    const theirs = new Set(host[key]);
    for (const token of theirs) if (!ours.has(token)) out.push(`${key}: "${token}" is not a token the motion record holds`);
    for (const token of ours)
      if (!theirs.has(token) && !record.hostMayOmit?.includes(`${FIELDS[key]} ${token}`))
        out.push(`${key}: the record's "${token}" is not declared`);
  }
  return out;
}

/** Where a host's words for the loops or reduced behaviours miss one, or name one the record cannot hold. */
export function recordIriDisagreements(
  host: { readonly loops: readonly string[]; readonly reducedBehaviours: readonly string[] },
  record: MotionRecordLists = motionRecordLists()
): readonly string[] {
  const out: string[] = [];
  for (const key of ['loops', 'reducedBehaviours'] as const) {
    const ours = new Set(record[key].map((m) => m.iri));
    const theirs = new Set(host[key]);
    for (const iri of theirs) if (!ours.has(iri)) out.push(`${key}: <${iri}> is not one the motion record names`);
    for (const iri of ours) if (!theirs.has(iri)) out.push(`${key}: the record's <${iri}> has no words`);
  }
  return out;
}

let detailTokens: TriggerDetailTokens | null = null;

/** The trigger detail's closed lists, read once. */
export function triggerDetailTokens(): TriggerDetailTokens {
  if (detailTokens) return detailTokens;
  const store = motionDeclarationStore(MOTION_ONTOLOGY_TTL, MOTION_RECORD_TTL);
  const reasons = checkDeclarations(store, store).map((p) => `${p.focus} ${p.message}`);
  const one = (subject: Term, predicate: string) => store.getObjects(subject as never, predicate, null)[0]?.value;
  const all = store.getSubjects(`${RDF}type`, `${MOTION}TriggerDetailToken`, null).map((t) => ({
    field: one(t, `${MOTION}detailField`) ?? '',
    token: one(t, `${MOTION}recordToken`) ?? '',
    order: Number(one(t, `${SH}order`) ?? 0),
  }));
  const listOf = (field: string): readonly string[] => {
    const list = all.filter((t) => t.field === field).sort((a, b) => a.order - b.order);
    if (!list.length) reasons.push(`<${field}> lists no token`);
    if (new Set(list.map((t) => t.token)).size !== list.length) reasons.push(`<${field}> lists a token twice`);
    return Object.freeze(list.map((t) => t.token));
  };
  const read = Object.freeze({
    combines: listOf(motion.combines.id),
    listenTo: listOf(motion.listenTo.id),
    actions: listOf(motion.triggerAction.id),
  });
  if (reasons.length) throw new MotionRecordTokenError(`motion-record.ttl: ${reasons.join('; ')}`);
  return (detailTokens = read);
}
