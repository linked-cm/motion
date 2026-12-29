/**
 * `@linked.cm/motion` — the core: the motion record's vocabulary, closed
 * lists and shapes, the ladder (rungs, thresholds, trigger groups, the
 * still-version gate), the one spring, the runtime-adapter contract and the
 * reduced-motion flag, the runtime and capability reader with
 * `runtimesCovering`, the `motion.runtime` setting's facts, the project scan
 * and the migration of earlier IRIs.
 *
 * Importing the core loads no runtime and no adapter (`./runtime`,
 * `./adapters/*`): a page that only needs the contract or the vocabulary
 * ships no player (`tests/exportIsolation.test.ts`).
 */
export * from './runtimeContract.js';
export * from './springSampler.js';
export * from './rungs.js';
export * from './runtimeVocabulary.js';
export * from './siteVocabulary.js';
export * from './runtimeSetting.js';
export * from './recordTokens.js';
export * from './recordShapes.js';
export * from './projectScan.js';
export * from './migration.js';
export * as motionVocabulary from './vocabulary.js';
export { MOTION_TURTLE, currentMotionTurtle, motionDeclarationStore, formerDeclarationIris } from './declarations.js';
