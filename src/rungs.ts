/**
 * The motion ladder: the rung a motion lands on, the
 * thresholds that force it, and the still version it owes — read from the
 * package's declaration (`ontologies/motion-rungs.ttl`) and any a host or
 * another package adds, never from code.
 *
 * THREE THINGS THIS MODULE EXISTS TO STOP.
 *
 * 1. *A rung chosen from a menu.* The rung is forced — by the trigger group's
 *    floor and by every threshold the authored motion crosses. Nobody picks
 *    "runtime" because a spring sounds nice; a host states the capability
 *    that forced it, which is also what gives a person something to argue
 *    with.
 *
 * 2. *A published motion with no still version.* Where the platform does not
 *    apply the reduced-motion preference, a missing branch is an INCOMPLETE
 *    DECLARATION rather than a preference. Publish is blocked until a declared
 *    fallback is confirmed, and the refusal is composed from the declaration
 *    — the trigger group's name, the rung's name and how it runs, the
 *    reduced-motion source. No sentence about a specific motion is stored.
 *
 * 3. *A ladder that grows by accident.* Rungs and thresholds are closed: a
 *    declaration naming a fourth rung is refused with the rung named, and
 *    each threshold has one predicate here, held equal to the Turtle by a
 *    test. Trigger groups are open: a package adds one with a token of its
 *    own; one reusing a token already declared is refused.
 *
 * The declaration is read as RDF (n3), so prefixes, the order of statements
 * and which file says what do not matter; several sources are one graph,
 * read in order, so a later source cannot displace an earlier group's token.
 */
import type { Store, Term } from 'n3';

import { checkDeclarations } from './declarationCheck.js';
import { motionDeclarationStore } from './declarations.js';
import { MOTION_ONTOLOGY_TTL } from '@linked.cm/motion-ont/turtle';
import { MOTION_RUNGS_TTL } from './turtle.js';
import { MOTION_NS } from './vocabulary.js';

const MOTION = MOTION_NS;
const SH = 'http://www.w3.org/ns/shacl#';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';

/* ── The closed half of the vocabulary ────────────────────────────────────── */

/**
 * Three rungs, and the set is closed. A fourth runtime is a capability fact
 * rather than a preference, and a project running two motion runtimes
 * doubles its bundle and halves its consistency.
 */
export type MotionRungId = 'css' | 'css-plus' | 'runtime';

export const RUNG_IDS: readonly MotionRungId[] = Object.freeze(['css', 'css-plus', 'runtime']);

const isRungId = (value: string): value is MotionRungId => (RUNG_IDS as readonly string[]).includes(value);

/**
 * Who applies the reduced-motion preference. `platform` inherits the behaviour
 * for free; `authored` must declare its own branch, and that single fact is what
 * the publish gate is derived from.
 */
export type ReducedMotionSource = 'platform' | 'authored';

/* ── The declaration ──────────────────────────────────────────────────────── */

export interface MotionRungDeclaration {
  /** The rung's IRI. */
  iri: string;
  id: MotionRungId;
  /** 1..3. The ladder is ordered, and the highest fired rung wins. */
  level: number;
  label: string;
  /** What actually runs it — "browser · transition", "runtime · spring…" (`motion:runsAs`). */
  runtime: string;
  reducedMotionSource: ReducedMotionSource;
  owesStillVersion: boolean;
  description: string;
}

/** A trigger group: what starts a motion, and the rung it forces (a floor). */
export interface MotionTriggerDeclaration {
  /** The group's IRI. */
  iri: string;
  /** The token an authored motion points at, e.g. `on-appear`. Unique. */
  token: string;
  label: string;
  order: number;
  /** The rung this group FORCES — a floor, never a ceiling. */
  rung: MotionRungId;
  reducedMotionSource: ReducedMotionSource;
  owesStillVersion: boolean;
  /** The package that shipped it. Absent for the package's own five. */
  providedBy?: string;
  description: string;
}

export interface MotionThresholdDeclaration {
  /** The threshold's IRI. */
  iri: string;
  id: string;
  order: number;
  forcesRung: MotionRungId;
  /** The shape of the test, so the declaration is checkable by eye. */
  signature: string;
  description: string;
}

export interface PublishGateDeclaration {
  iri: string;
  label: string;
  blocksPublish: boolean;
  /** How the gate is discharged. `confirm-declared-fallback` today. */
  dischargedBy: string;
  owedWhen: string;
  description: string;
}

/**
 * Why a declaration was rejected. Structured: the refusal names the offending
 * term and the rule it broke, and it stays true when the rule changes.
 */
export interface DeclarationRefusal {
  kind: 'rung-set-closed' | 'unknown-rung' | 'duplicate-trigger-token' | 'threshold-set-closed' | 'shape';
  /** The subject that was refused (an IRI). */
  subject: string;
  /** The term it named that caused the refusal, where there is one. */
  named?: string;
}

/** The ladder. `T` is the trigger group as a host reads it (with its own words). */
export interface MotionLadder<T extends MotionTriggerDeclaration = MotionTriggerDeclaration> {
  gate: PublishGateDeclaration;
  rungs: Record<MotionRungId, MotionRungDeclaration>;
  /** In declared order. Open — a package may add to it. */
  triggers: readonly T[];
  /** In declared order. Closed, because each needs a predicate below. */
  thresholds: readonly MotionThresholdDeclaration[];
  /** What the merge refused, and why. Empty for the package's own declaration. */
  refusals: readonly DeclarationRefusal[];
}

/** What resolving a motion reads: the ladder without its refusals, so a host may extend either. */
export type MotionLadderFacts<
  T extends MotionTriggerDeclaration = MotionTriggerDeclaration,
  R extends MotionRungDeclaration = MotionRungDeclaration,
> = Pick<MotionLadder<T>, 'gate' | 'triggers' | 'thresholds'> & { rungs: Record<MotionRungId, R> };

/* ── Reading the declaration ──────────────────────────────────────────────── */

const tail = (iri: string) => iri.split(/[#/]/).filter(Boolean).at(-1) ?? iri;

/**
 * Read the ladder: the package's own declaration, then each of `sources`
 * (a host's, a package's), in order. Several sources are one graph, and it is
 * how a package ships a sixth trigger group: the ladder gains it with no code
 * change here. Earlier Linked IRIs are read as current (`dcterms:replaces`).
 */
export function parseMotionLadder(...sources: string[]): MotionLadder {
  const all = [MOTION_ONTOLOGY_TTL, MOTION_RUNGS_TTL, ...sources];
  const store: Store = motionDeclarationStore(...all);
  const perSource = all.map((text) => motionDeclarationStore(text));
  const refusals: DeclarationRefusal[] = checkDeclarations(store, motionDeclarationStore(MOTION_RUNGS_TTL)).map(
    (p) => ({ kind: 'shape' as const, subject: p.focus, named: `${p.path ? `${tail(p.path)} ` : ''}${p.message}` })
  );
  const one = (subject: Term | string, predicate: string) => store.getObjects(subject as never, predicate, null)[0];
  const text = (subject: Term, predicate: string) => {
    const values = store.getObjects(subject as never, predicate, null);
    return (values.find((v) => (v as { language?: string }).language === 'en') ?? values[0])?.value ?? '';
  };
  const flag = (subject: Term, predicate: string) => one(subject, predicate)?.value === 'true';
  const order = (subject: Term) => Number(one(subject, `${SH}order`)?.value ?? 0);
  const source = (subject: Term): ReducedMotionSource =>
    one(subject, `${MOTION}reducedMotionSource`)?.value === 'authored' ? 'authored' : 'platform';
  /* Members of a class, in the order their sources declare them (first declaration wins). */
  const members = (cls: string): Term[] => {
    const seen = new Set<string>();
    const out: Term[] = [];
    for (const s of perSource)
      for (const m of s.getSubjects(`${RDF}type`, `${MOTION}${cls}`, null))
        if (!seen.has(m.value)) {
          seen.add(m.value);
          out.push(m);
        }
    return out;
  };

  const gateTerm = members('PublishGate')[0];
  const gate: PublishGateDeclaration = {
    iri: gateTerm?.value ?? '',
    label: gateTerm ? text(gateTerm, `${SH}name`) : '',
    blocksPublish: gateTerm ? flag(gateTerm, `${MOTION}blocksPublish`) : false,
    dischargedBy: gateTerm ? (one(gateTerm, `${MOTION}dischargedBy`)?.value ?? '') : '',
    owedWhen: gateTerm ? (one(gateTerm, `${MOTION}owedWhen`)?.value ?? '') : '',
    description: gateTerm ? text(gateTerm, `${SH}description`) : '',
  };

  const rungs: Partial<Record<MotionRungId, MotionRungDeclaration>> = {};
  for (const r of members('MotionRung')) {
    const id = tail(r.value);
    // The rung set is closed. A package declaring a fourth runtime is refused
    // with the rung named, rather than silently widening the ladder.
    if (!isRungId(id)) {
      refusals.push({ kind: 'rung-set-closed', subject: r.value, named: id });
      continue;
    }
    rungs[id] = {
      iri: r.value,
      id,
      level: order(r),
      label: text(r, `${SH}name`),
      runtime: one(r, `${MOTION}runsAs`)?.value ?? '',
      reducedMotionSource: source(r),
      owesStillVersion: flag(r, `${MOTION}owesStillVersion`),
      description: text(r, `${SH}description`),
    };
  }
  const rungOf = (iri: string | undefined): MotionRungId | undefined => {
    const id = iri ? tail(iri) : '';
    return isRungId(id) && rungs[id]?.iri === iri ? id : undefined;
  };

  const triggers: MotionTriggerDeclaration[] = [];
  const seenTokens = new Set<string>();
  for (const g of members('MotionTriggerGroup')) {
    const token = one(g, `${MOTION}groupToken`)?.value ?? '';
    const floor = one(g, `${MOTION}floorRung`)?.value;
    const rung = rungOf(floor);
    // A group must land on one of the declared rungs, and its token must be
    // its own. Both refusals name the term, because "your trigger was
    // ignored" is the failure this file exists to avoid.
    if (!rung) {
      refusals.push({ kind: 'unknown-rung', subject: g.value, named: floor ? tail(floor) : '' });
      continue;
    }
    if (seenTokens.has(token)) {
      refusals.push({ kind: 'duplicate-trigger-token', subject: g.value, named: token });
      continue;
    }
    seenTokens.add(token);
    const providedBy = one(g, `${MOTION}providedBy`)?.value;
    triggers.push({
      iri: g.value,
      token,
      label: text(g, `${SH}name`),
      order: order(g),
      rung,
      reducedMotionSource: source(g),
      owesStillVersion: flag(g, `${MOTION}owesStillVersion`),
      ...(providedBy ? { providedBy } : {}),
      description: text(g, `${SH}description`),
    });
  }
  triggers.sort((a, b) => a.order - b.order);

  const implemented = new Set(MOTION_THRESHOLD_TESTS.map((t) => t.id));
  const thresholds: MotionThresholdDeclaration[] = [];
  for (const t of members('MotionThreshold')) {
    const target = one(t, `${MOTION}forcesRung`)?.value;
    const forcesRung = rungOf(target);
    if (!forcesRung) {
      refusals.push({ kind: 'unknown-rung', subject: t.value, named: target ? tail(target) : '' });
      continue;
    }
    // Thresholds are closed: one this file has no predicate for names a test
    // nothing implements.
    if (!implemented.has(tail(t.value))) {
      refusals.push({ kind: 'threshold-set-closed', subject: t.value, named: tail(t.value) });
      continue;
    }
    thresholds.push({
      iri: t.value,
      id: tail(t.value),
      order: order(t),
      forcesRung,
      signature: one(t, `${MOTION}testSignature`)?.value ?? '',
      description: text(t, `${SH}description`),
    });
  }
  thresholds.sort((a, b) => a.order - b.order);

  return {
    gate,
    rungs: rungs as Record<MotionRungId, MotionRungDeclaration>,
    triggers,
    thresholds,
    refusals,
  };
}

let ladder: MotionLadder | null = null;

/** The package's own ladder, read once. */
export const motionLadder = (): MotionLadder => (ladder ??= parseMotionLadder());

/* ── What was authored ────────────────────────────────────────────────────── */

/**
 * One authored motion. The flags are facts about what it has to do, and the
 * thresholds read them — there is no "rung" field, because the rung is derived
 * and a stored one would be the first thing to go stale.
 */
export interface AuthoredMotion {
  id: string;
  label: string;
  /** The token of the trigger group that starts it (`motion:groupToken`). */
  trigger: string;
  /** Keyframes. Two is a transition; a third is an animation. */
  steps?: number;
  /** Reversible halfway, carrying velocity rather than restarting. */
  interruptible?: boolean;
  /** Driven by drag position and release velocity. */
  gestureDriven?: boolean;
  /** Animating between two different trees, which means measuring both. */
  crossTreeLayout?: boolean;
  /** Progress tied to the scroll position. */
  scrollDriven?: boolean;
  /** The declared still version, and whether a person has confirmed it. */
  stillVersion?: { fallbackId: string; label?: string; confirmed: boolean };
}

/* ── The thresholds, one predicate per declared id ────────────────────────── */

interface MotionThresholdTest {
  id: string;
  matches: (motion: AuthoredMotion) => boolean;
}

/**
 * Unlike the control procedure, these are NOT first match wins: every threshold
 * is evaluated and the highest rung any of them forces is where the motion
 * lands. A control has to be one control; a rung has to be high enough for
 * everything the motion does at once.
 *
 * The ids are the declaration's ids and the test asserts it. Adding one here
 * without adding it to the TTL is a test failure, not a silent behaviour change.
 */
export const MOTION_THRESHOLD_TESTS: readonly MotionThresholdTest[] =
  Object.freeze([
    {
      id: 'interruptible-mid-flight',
      matches: (m) => m.interruptible === true,
    },
    { id: 'gesture-driven', matches: (m) => m.gestureDriven === true },
    {
      id: 'layout-change-between-trees',
      matches: (m) => m.crossTreeLayout === true,
    },
    { id: 'more-than-two-steps', matches: (m) => (m.steps ?? 2) > 2 },
    { id: 'progress-tied-to-scroll', matches: (m) => m.scrollDriven === true },
    // Total, and deliberately last: a motion that asks for nothing special
    // stays in CSS rather than falling through to no rung at all.
    { id: 'one-property-one-state-change', matches: () => true },
  ]);

/* ── Resolution ───────────────────────────────────────────────────────────── */

/** Why the motion landed on the rung it did — the floor, plus what fired. */
export interface RungForce {
  source: 'trigger' | 'threshold';
  /** The trigger's token, or the threshold's id. */
  id: string;
  rung: MotionRungId;
}

export type StillVersionStatus =
  /** Nothing owed: the platform applies the preference here. */
  | 'not-owed'
  /** Owed, and no fallback declared at all. */
  | 'undeclared'
  /** Declared, but nobody has confirmed it. A suggestion, not a promise. */
  | 'unconfirmed'
  /** Declared and confirmed. The gate is discharged. */
  | 'confirmed';

/**
 * Why publish is blocked, in structured form. Every field is read from the
 * declaration, so the sentence is composed rather than stored — one wording
 * change never has to be chased across surfaces, and the rung that owes it is
 * always named.
 */
export interface StillVersionRefusal {
  kind: 'missing-still-version';
  reason: 'no-fallback-declared' | 'fallback-unconfirmed';
  motionId: string;
  motionLabel: string;
  triggerToken: string;
  triggerLabel: string;
  rungId: MotionRungId;
  rungLabel: string;
  rungRuntime: string;
  /** Which declared fact owes it. Both, where the trigger escalated too. */
  owedBy: readonly ('trigger' | 'rung')[];
  /** `authored` — the reason the platform will not do it for you. */
  reducedMotionSource: ReducedMotionSource;
  /** From the gate declaration: `confirm-declared-fallback`. */
  dischargedBy: string;
  /** The fallback awaiting confirmation, when there is one. */
  fallbackLabel?: string;
}

export interface ResolvedMotion<
  T extends MotionTriggerDeclaration = MotionTriggerDeclaration,
  R extends MotionRungDeclaration = MotionRungDeclaration,
> {
  outcome: 'resolved';
  motionId: string;
  motionLabel: string;
  trigger: T;
  /** The rung it landed on, after the trigger's floor and every threshold. */
  rung: R;
  /** The floor first, then every threshold that fired, in declared order. */
  forcedBy: readonly RungForce[];
  /** True where the rung is above the trigger's floor. */
  escalated: boolean;
  owesStillVersion: boolean;
  owedBy: readonly ('trigger' | 'rung')[];
  stillVersion: StillVersionStatus;
  refusal?: StillVersionRefusal;
}

/**
 * An authored motion pointing at a trigger no source declares. Not an error to
 * throw: a package can be uninstalled while its motions remain authored, and the
 * panel has to be able to say so rather than crash or silently drop the row.
 */
export interface UnknownTriggerMotion {
  outcome: 'unknown-trigger';
  motionId: string;
  motionLabel: string;
  trigger: string;
}

export type MotionResolution<
  T extends MotionTriggerDeclaration = MotionTriggerDeclaration,
  R extends MotionRungDeclaration = MotionRungDeclaration,
> = ResolvedMotion<T, R> | UnknownTriggerMotion;

/** `strict` is off in the root tsconfig, so narrowing is explicit everywhere. */
export const isResolvedMotion = <T extends MotionTriggerDeclaration, R extends MotionRungDeclaration>(
  resolution: MotionResolution<T, R>
): resolution is ResolvedMotion<T, R> => resolution.outcome === 'resolved';

/**
 * Resolve one authored motion to its trigger group, its rung, and what it owes.
 *
 * The rung is the highest of the trigger's floor and every threshold that fires.
 * `forcedBy` keeps all of them, so the editor can state the cause — "this needs
 * the motion runtime: the drag has to hand velocity to a spring" — rather than
 * announcing a rung and leaving the person to guess why.
 */
export function resolveMotion<T extends MotionTriggerDeclaration, R extends MotionRungDeclaration = MotionRungDeclaration>(
  motion: AuthoredMotion,
  declaration: MotionLadderFacts<T, R>
): MotionResolution<T, R> {
  const trigger = declaration.triggers.find((t) => t.token === motion.trigger);
  if (!trigger) {
    return {
      outcome: 'unknown-trigger',
      motionId: motion.id,
      motionLabel: motion.label,
      trigger: motion.trigger,
    };
  }

  const forcedBy: RungForce[] = [
    { source: 'trigger', id: trigger.token, rung: trigger.rung },
  ];
  const implemented = new Map(
    MOTION_THRESHOLD_TESTS.map((test) => [test.id, test.matches])
  );
  for (const threshold of declaration.thresholds) {
    const matches = implemented.get(threshold.id);
    if (matches && matches(motion)) {
      forcedBy.push({
        source: 'threshold',
        id: threshold.id,
        rung: threshold.forcesRung,
      });
    }
  }

  const levelOf = (id: MotionRungId) => declaration.rungs[id]?.level ?? 0;
  const highest = forcedBy.reduce((winner, force) =>
    levelOf(force.rung) > levelOf(winner.rung) ? force : winner
  );
  const rung = declaration.rungs[highest.rung];

  const owedBy: ('trigger' | 'rung')[] = [];
  if (trigger.owesStillVersion) owedBy.push('trigger');
  if (rung.owesStillVersion) owedBy.push('rung');
  const owesStillVersion = owedBy.length > 0;

  const stillVersion: StillVersionStatus = !owesStillVersion
    ? 'not-owed'
    : !motion.stillVersion
      ? 'undeclared'
      : motion.stillVersion.confirmed
        ? 'confirmed'
        : 'unconfirmed';

  const resolved: ResolvedMotion<T, R> = {
    outcome: 'resolved',
    motionId: motion.id,
    motionLabel: motion.label,
    trigger,
    rung,
    forcedBy,
    escalated: rung.id !== trigger.rung,
    owesStillVersion,
    owedBy,
    stillVersion,
  };

  if (stillVersion === 'undeclared' || stillVersion === 'unconfirmed') {
    resolved.refusal = {
      kind: 'missing-still-version',
      reason:
        stillVersion === 'undeclared'
          ? 'no-fallback-declared'
          : 'fallback-unconfirmed',
      motionId: motion.id,
      motionLabel: motion.label,
      triggerToken: trigger.token,
      triggerLabel: trigger.label,
      rungId: rung.id,
      rungLabel: rung.label,
      rungRuntime: rung.runtime,
      owedBy,
      // The fact that explains why the platform will not do it. Where both owe,
      // the rung is the stronger statement and the one worth naming.
      reducedMotionSource: owedBy.includes('rung')
        ? rung.reducedMotionSource
        : trigger.reducedMotionSource,
      dischargedBy: declaration.gate.dischargedBy,
      ...(motion.stillVersion
        ? {
            fallbackLabel:
              motion.stillVersion.label ?? motion.stillVersion.fallbackId,
          }
        : {}),
    };
  }

  return resolved;
}

/* ── The publish gate ─────────────────────────────────────────────────────── */

export interface PublishGateResult {
  outcome: 'clear' | 'blocked';
  refusals: readonly StillVersionRefusal[];
  /** Motions that owed a still version and have a confirmed one. */
  confirmed: readonly string[];
  /** Motions that owed nothing. Counted so the gate can show its working. */
  notOwed: readonly string[];
}

/**
 * Publish is blocked until a declared fallback is CONFIRMED for everything that
 * owes a still version.
 *
 * Confirmed, not generated: the editor may offer a generated cross-fade and
 * confirming it is one click, but an unconfirmed fallback is a suggestion and a
 * published one is a promise. `blocksPublish` is read from the declaration
 * rather than assumed, so the gate can be relaxed by declaration if it is ever
 * ruled to be advisory — and today it is not.
 *
 * Motions with an unknown trigger are NOT judged here. They are a different
 * problem with a different fix (install the package, or delete the motion), and
 * the panel model surfaces them separately rather than folding two causes into
 * one blocked publish.
 */
export function motionPublishGate(
  motions: readonly AuthoredMotion[],
  declaration: MotionLadderFacts<MotionTriggerDeclaration>
): PublishGateResult {
  const refusals: StillVersionRefusal[] = [];
  const confirmed: string[] = [];
  const notOwed: string[] = [];

  for (const motion of motions) {
    const resolution = resolveMotion(motion, declaration);
    if (!isResolvedMotion(resolution)) continue;
    if (resolution.refusal) refusals.push(resolution.refusal);
    else if (resolution.owesStillVersion) confirmed.push(resolution.motionId);
    else notOwed.push(resolution.motionId);
  }

  return {
    outcome:
      refusals.length > 0 && declaration.gate.blocksPublish
        ? 'blocked'
        : 'clear',
    refusals,
    confirmed,
    notOwed,
  };
}

/**
 * Renders a refusal into a sentence that NAMES the trigger, the rung, why the
 * platform will not do it, and the one action.
 *
 * Kept beside the resolution for the same reason `refusalMessage` lives beside
 * `deriveControl`: a law implemented once per surface is not a law. Every word
 * that varies comes from the declaration.
 */
export function stillVersionRefusalMessage(
  refusal: StillVersionRefusal
): string {
  const owes =
    refusal.reducedMotionSource === 'authored'
      ? `The platform does not apply the reduced-motion preference to ${refusal.rungLabel.toLowerCase()} motion, so this owes a still version`
      : `This owes a still version`;
  const state =
    refusal.reason === 'no-fallback-declared'
      ? 'None is declared'
      : `"${refusal.fallbackLabel}" is declared but not confirmed`;
  const action =
    refusal.dischargedBy === 'confirm-declared-fallback'
      ? 'Publish is blocked until a declared fallback is confirmed'
      : `Publish is blocked until the gate is discharged (${refusal.dischargedBy})`;
  return (
    `"${refusal.motionLabel}" starts on ${refusal.triggerLabel} and runs at ` +
    `${refusal.rungLabel} (${refusal.rungRuntime}). ${owes}. ${state}. ${action}.`
  );
}
