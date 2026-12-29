/**
 * Motion runtimes, read: the capabilities a motion may need and the runtimes
 * that can play what CSS cannot (`ontologies/motion-runtimes.ttl`).
 *
 * Every `motion:MotionRuntime` and `motion:MotionCapability` — the package's
 * own and any another package declares (`extensions`, a package's Turtle as
 * a host admitted it) — is held to the same SHACL shapes, so a package's
 * adapter facts are read exactly as the package's own. A declaration written
 * with the earlier vocabulary is read as the current one.
 *
 * `runtimesCovering` is the pure function the package gives a host: given
 * what a motion needs and the runtimes declared, which can play it, smallest
 * first. A runtime declared for detection only (no adapter yet) is never one
 * of them. Which one a project USES — and which one a host may add to a
 * project — is the host's policy, not this file's.
 */
import type { Term } from 'n3';

import { checkDeclarations } from './declarationCheck.js';
import { currentMotionTurtle, motionDeclarationStore } from './declarations.js';
import type { MotionRungId } from './rungs.js';
import { MOTION_ONTOLOGY_TTL } from '@linked.cm/motion-ont/turtle';
import { MOTION_RUNGS_TTL, MOTION_RUNTIMES_TTL } from './turtle.js';
import { MOTION_NS } from './vocabulary.js';

const MOTION = MOTION_NS;
const SH = 'http://www.w3.org/ns/shacl#';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';

const tail = (iri: string) => iri.split(/[#/]/).filter(Boolean).at(-1) ?? iri;

export interface MotionCapabilityDeclaration {
  readonly iri: string;
  /** The IRI's last segment — `scroll-linked`. */
  readonly id: string;
  readonly order: number;
  readonly name: string;
  /** The CSS rung that meets it, where one can; absent: only a runtime. */
  readonly cssRung?: MotionRungId;
  /** Who stills it under reduced motion: the platform, or the author (`motion:reducedMotionSource`). Absent: as its rung says. */
  readonly reducedMotionSource?: 'platform' | 'authored';
  /** Authored reduced motion: the platform will not still it, so it owes a still version (`motion:owesStillVersion`). */
  readonly owesStillVersion: boolean;
}

/** How a project that already uses a library is found: its package names and import patterns. */
export interface MotionRuntimeDetection {
  /** The npm packages that mean it is there — `gsap`, `@react-spring/web`. */
  readonly packageNames: readonly string[];
  /** Import specifiers or named imports that mean it is used — `gsap/ScrollTrigger`, `AnimationMixer`. */
  readonly imports: readonly string[];
  /** What an import says the project needs (`gsap/Flip` → layout projection), for the project scan. */
  readonly importNeeds: readonly { readonly pattern: string; readonly capability: string }[];
}

/** Where a runtime's adapter is: an entry to import, or none yet (detection only). */
export type MotionRuntimeAdapterEntry =
  /** The adapter module, by its declared entry (`@acme/motion-adapter/adapter`). */
  | { readonly kind: 'module'; readonly entry: string }
  /** Written into each page by the host's own runtime; nothing to import. */
  | { readonly kind: 'generated-per-page' }
  /** Detection only: the library is known, no adapter plays it yet. */
  | { readonly kind: 'none'; readonly reason: string };

export interface MotionRuntimeDeclaration {
  readonly iri: string;
  readonly id: string;
  readonly order: number;
  readonly name: string;
  /** A shorter name for a short place (`motion:shortName`) — "Motion"; absent: the name. */
  readonly shortName?: string;
  /** Capability IRIs it covers. */
  readonly capabilities: ReadonlySet<string>;
  readonly bundleKb: number;
  /**
   * What a page downloads for it, gzipped, in KB (`motion:transferKb`):
   * measured the same way for every runtime that declares it (bundled and
   * minified with esbuild, then gzipped at level 9), so two runtimes can be
   * compared.
   * `bundleKb` is each runtime's own guard and is not one unit across
   * runtimes. Absent: not measured (a detection-only runtime adds nothing).
   */
  readonly transferKb?: number;
  readonly reducedMotionHandling: string;
  readonly licence: string;
  readonly adapter: MotionRuntimeAdapterEntry;
  /** Written into each page; nothing to install or detect. */
  readonly generatedPerPage: boolean;
  /** How a project that already uses it is found. */
  readonly detection?: MotionRuntimeDetection;
  /** The npm package whose Turtle declared it, where a package did (`motion:declaredByPackage`). */
  readonly declaredBy?: string;
}

export interface MotionRuntimeVocabulary {
  readonly capabilities: readonly MotionCapabilityDeclaration[];
  readonly capabilityByIri: ReadonlyMap<string, MotionCapabilityDeclaration>;
  readonly runtimes: readonly MotionRuntimeDeclaration[];
}

export class MotionRuntimeDeclarationError extends Error {}

const RUNG_IRIS: ReadonlyMap<string, MotionRungId> = new Map([
  [`${MOTION}rung/css`, 'css'],
  [`${MOTION}rung/css-plus`, 'css-plus'],
  [`${MOTION}rung/runtime`, 'runtime'],
]);

/** What the runtime reader reads besides the package's own Turtle. */
export interface MotionRuntimeSources {
  /** Other packages' declarations (each package's Turtle, as a host admitted it). */
  readonly extensions?: readonly string[];
  /** Where the error says the declarations came from. */
  readonly label?: string;
}

/**
 * `motion:MotionRuntime` as a kind a host may admit from packages: the kind's
 * IRI, the Turtle holding the shapes its members are held to, and the Turtle
 * those shapes refer to (the rungs a capability names), the property a host
 * stamps on an admitted member to say which package declared it, and how a
 * package's Turtle written with the earlier vocabulary is read as current.
 */
export const MOTION_RUNTIME_KIND = Object.freeze({
  kind: `${MOTION}MotionRuntime`,
  shapes: MOTION_RUNTIMES_TTL,
  context: Object.freeze([MOTION_ONTOLOGY_TTL, MOTION_RUNGS_TTL]),
  declaredBy: `${MOTION}declaredByPackage`,
  normalize: currentMotionTurtle,
});

/** Does this runtime have an adapter that can play motions (not detection only)? */
export const playable = (runtime: MotionRuntimeDeclaration): boolean => runtime.adapter.kind !== 'none';

export function parseMotionRuntimes(sources: MotionRuntimeSources = {}): MotionRuntimeVocabulary {
  const shapes = motionDeclarationStore(MOTION_RUNTIMES_TTL);
  /* Each text once: parsing one twice would mint its blank nodes twice. */
  const store = motionDeclarationStore(...new Set([MOTION_ONTOLOGY_TTL, MOTION_RUNGS_TTL, MOTION_RUNTIMES_TTL, ...(sources.extensions ?? [])]));
  const problems = checkDeclarations(store, shapes);
  const reasons = problems.map((p) => `${p.focus}${p.path ? ` ${tail(p.path)}` : ''} ${p.message}`);
  const all = (subject: Term | string, predicate: string) => store.getObjects(subject as never, predicate, null);
  const one = (subject: Term | string, predicate: string) => all(subject, predicate)[0];
  const members = (cls: string) => store.getSubjects(`${RDF}type`, `${MOTION}${cls}`, null);
  const english = (subject: Term, predicate: string) => {
    const values = all(subject, predicate);
    return (values.find((v) => (v as { language?: string }).language === 'en') ?? values[0])?.value ?? '';
  };
  const order = (subject: Term) => Number(one(subject, `${SH}order`)?.value ?? 0);
  const byOrder = <T extends { order: number; iri: string }>(items: T[]): T[] =>
    items.sort((a, b) => a.order - b.order || a.iri.localeCompare(b.iri));

  const capabilities = byOrder<MotionCapabilityDeclaration>(
    members('MotionCapability').map((c): MotionCapabilityDeclaration => {
      const rungIri = one(c, `${MOTION}cssRung`)?.value;
      const cssRung = rungIri ? RUNG_IRIS.get(rungIri) : undefined;
      if (rungIri && !cssRung) reasons.push(`${c.value} motion:cssRung names no declared rung`);
      const source = one(c, `${MOTION}reducedMotionSource`)?.value;
      if (source === 'authored' && one(c, `${MOTION}owesStillVersion`)?.value !== 'true')
        reasons.push(`${c.value} leaves reduced motion to the author, so it owes a still version`);
      return {
        iri: c.value,
        id: tail(c.value),
        order: order(c),
        name: english(c, `${SH}name`),
        ...(cssRung && cssRung !== 'runtime' ? { cssRung } : {}),
        ...(source === 'platform' || source === 'authored' ? { reducedMotionSource: source } : {}),
        owesStillVersion: one(c, `${MOTION}owesStillVersion`)?.value === 'true',
      };
    })
  );
  const runtimes = byOrder<MotionRuntimeDeclaration>(
    members('MotionRuntime').map((r): MotionRuntimeDeclaration => {
      const generatedPerPage = one(r, `${MOTION}generatedPerPage`)?.value === 'true';
      const entry = one(r, `${MOTION}adapterEntry`)?.value;
      const none = one(r, `${MOTION}noAdapterYet`);
      const packageNames = all(r, `${MOTION}detectPackage`).map((p) => p.value).sort();
      const declaredBy = one(r, `${MOTION}declaredByPackage`)?.value;
      /* Exactly one way to play it: written per page, an adapter entry, or none yet. */
      const ways = [generatedPerPage, Boolean(entry), Boolean(none)].filter(Boolean).length;
      if (ways !== 1)
        reasons.push(`${r.value} says exactly one of: written into each page, an adapter entry, or no adapter yet`);
      if (!generatedPerPage && !packageNames.length)
        reasons.push(`${r.value} is not written into each page, so it names the package that finds it`);
      const adapter: MotionRuntimeAdapterEntry = generatedPerPage
        ? { kind: 'generated-per-page' }
        : entry
          ? { kind: 'module', entry }
          : { kind: 'none', reason: none ? (english(r, `${MOTION}noAdapterYet`) || none.value) : '' };
      const bundleKb = Number(one(r, `${MOTION}bundleKb`)?.value ?? 0);
      if (!Number.isFinite(bundleKb) || bundleKb < 0)
        reasons.push(`${r.value} motion:bundleKb must be a non-negative number`);
      if (adapter.kind === 'none' && bundleKb !== 0)
        reasons.push(`${r.value} has no adapter yet, so it adds nothing to a page: its motion:bundleKb is 0`);
      const transferValue = one(r, `${MOTION}transferKb`)?.value;
      const transferKb = transferValue === undefined ? undefined : Number(transferValue);
      if (transferKb !== undefined && (!Number.isFinite(transferKb) || transferKb < 0))
        reasons.push(`${r.value} motion:transferKb must be a non-negative number`);
      if (adapter.kind === 'none' && transferKb !== undefined && transferKb !== 0)
        reasons.push(`${r.value} has no adapter yet, so it adds nothing to a page: its motion:transferKb is 0 or not said`);
      return {
        iri: r.value,
        id: tail(r.value),
        order: order(r),
        name: english(r, `${SH}name`),
        ...(one(r, `${MOTION}shortName`) ? { shortName: english(r, `${MOTION}shortName`) } : {}),
        capabilities: new Set(all(r, `${MOTION}capability`).map((c) => c.value)),
        bundleKb,
        ...(transferKb !== undefined ? { transferKb } : {}),
        reducedMotionHandling: english(r, `${MOTION}reducedMotionHandling`),
        licence: one(r, `${MOTION}licence`)?.value ?? '',
        adapter,
        generatedPerPage,
        ...(packageNames.length
          ? {
              detection: {
                packageNames,
                imports: all(r, `${MOTION}detectImport`).map((i) => i.value).sort(),
                importNeeds: all(r, `${MOTION}importNeeds`)
                  .map((n) => ({ pattern: one(n, `${MOTION}importPattern`)?.value ?? '', capability: one(n, `${MOTION}capability`)?.value ?? '' }))
                  .sort((a, b) => a.pattern.localeCompare(b.pattern) || a.capability.localeCompare(b.capability)),
              },
            }
          : {}),
        ...(declaredBy ? { declaredBy } : {}),
      };
    })
  );
  if (!runtimes.length) reasons.push('no motion:MotionRuntime is declared');
  if (reasons.length)
    throw new MotionRuntimeDeclarationError(`${sources.label ?? 'motion-runtimes.ttl'}: ${reasons.join('; ')}`);
  return Object.freeze({
    capabilities: Object.freeze(capabilities),
    capabilityByIri: new Map(capabilities.map((c) => [c.iri, c])),
    runtimes: Object.freeze(runtimes),
  });
}

/**
 * The declared runtimes with an adapter that cover every capability `needs`
 * names, smallest first — by transfer size (`motion:transferKb`, one unit
 * across runtimes), falling back to `motion:bundleKb` where a runtime has no
 * transfer size. A detection-only runtime is never one of them.
 */
export function runtimesCovering(
  needs: Iterable<string>,
  runtimes: readonly MotionRuntimeDeclaration[]
): readonly MotionRuntimeDeclaration[] {
  const wanted = [...needs];
  return runtimes
    .filter((r) => playable(r) && wanted.every((need) => r.capabilities.has(need)))
    .sort((a, b) => (a.transferKb ?? a.bundleKb) - (b.transferKb ?? b.bundleKb) || a.order - b.order);
}

let declaredRuntimes: MotionRuntimeVocabulary | null = null;

/** The package's own capabilities and runtimes, read once. */
export const motionRuntimeVocabulary = (): MotionRuntimeVocabulary => (declaredRuntimes ??= parseMotionRuntimes());
