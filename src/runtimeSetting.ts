/**
 * `motion.runtime`, as the package declares it (`motion-runtimes.ttl`,
 * `msetting:runtime`): an `edit:Setting` in the open editing vocabulary —
 * its key, its strictest value (this package's own runtime, so a level that
 * cannot be read still plays), whether a level may lock it, and the levels a
 * project may set it at. A host resolves it through its own settings
 * cascade, adding its own level and default; nothing here knows the host.
 * The runtime is never written into the motion record.
 */
import type { Term } from 'n3';

import { checkDeclarations } from './declarationCheck.js';
import { motionDeclarationStore } from './declarations.js';
import { playable, type MotionRuntimeDeclaration } from './runtimeVocabulary.js';
import { MOTION_ONTOLOGY_TTL } from '@linked.cm/motion-ont/turtle';
import { MOTION_RUNGS_TTL, MOTION_RUNTIMES_TTL } from './turtle.js';
import { MOTION_NS } from './vocabulary.js';

const MOTION = MOTION_NS;
const SH = 'http://www.w3.org/ns/shacl#';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
/** The open editing vocabulary (`@linked.cm/editing`). */
export const EDIT_NS = 'https://linked.cm/ont/editing/';

export interface MotionRuntimeSettingFacts {
  readonly iri: string;
  /** `motion.runtime`. */
  readonly key: string;
  readonly name: string;
  readonly description?: string;
  /** What a level that cannot be read resolves as: this package's runtime. */
  readonly strictest: string;
  readonly lockable: boolean;
  /** The levels the setting names, as declared (a host orders them). */
  readonly levels: readonly string[];
}

export class MotionRuntimeSettingError extends Error {}

/**
 * Read the setting (the package's own, plus whatever `extensions` say about
 * it — a host's level and default), held to `https://linked.cm/shape/motion/MotionRuntimeSettingShape`.
 * `runtimes` are the runtimes it may name; its strictest must be one of the
 * package's own with an adapter.
 */
export function parseMotionRuntimeSettingFacts(
  runtimes: readonly MotionRuntimeDeclaration[],
  extensions: readonly string[] = []
): MotionRuntimeSettingFacts {
  const store = motionDeclarationStore(...new Set([MOTION_ONTOLOGY_TTL, MOTION_RUNGS_TTL, MOTION_RUNTIMES_TTL, ...extensions]));
  const settings = store.getSubjects(`${RDF}type`, `${MOTION}MotionRuntimeSetting`, null);
  const reasons = checkDeclarations(store, motionDeclarationStore(MOTION_RUNTIMES_TTL), ['https://linked.cm/shape/motion/MotionRuntimeSettingShape']).map(
    (p) => `${p.focus}${p.path ? ` ${p.path.split(/[#/]/).at(-1)}` : ''} ${p.message}`
  );
  if (settings.length !== 1) reasons.push(`declares ${settings.length} motion:MotionRuntimeSetting, where exactly one is needed`);
  const setting: Term | undefined = settings[0];
  const one = (predicate: string) => (setting ? store.getObjects(setting, predicate, null)[0] : undefined);
  const english = (predicate: string) => {
    const values = setting ? store.getObjects(setting, predicate, null) : [];
    return (values.find((v) => (v as { language?: string }).language === 'en') ?? values[0])?.value;
  };
  const strictest = one(`${EDIT_NS}strictest`)?.value ?? '';
  const strict = runtimes.find((r) => r.iri === strictest);
  /* The fail-closed value must play: an outage never stops the page. */
  if (strictest && (!strict || !playable(strict) || strict.declaredBy))
    reasons.push(`${setting?.value} edit:strictest must be one of this package's own runtimes with an adapter`);
  if (reasons.length) throw new MotionRuntimeSettingError(`motion.runtime setting: ${reasons.join('; ')}`);
  const description = english(`${SH}description`);
  return Object.freeze({
    iri: setting!.value,
    key: one(`${MOTION}settingKey`)!.value,
    name: english(`${SH}name`) ?? '',
    ...(description ? { description } : {}),
    strictest,
    lockable: one(`${EDIT_NS}lockable`)?.value === 'true',
    levels: Object.freeze(store.getObjects(setting!, `${EDIT_NS}levels`, null).map((l) => l.value)),
  });
}
