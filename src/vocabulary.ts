/**
 * The motion record's vocabulary as constants (`@linked.cm/motion/vocabulary`).
 *
 * The ontology (`@linked.cm/motion-ont`) and Turtle (`ontologies/motion-record.ttl`) are the
 * source of truth; this module repeats only what a caller that cannot load
 * Turtle needs to read, validate and migrate a saved record: the record's
 * classes and properties, the loops and reduced behaviours it names by IRI,
 * the record shapes' node-shape IRIs, and every earlier IRI of each.
 * `tests/vocabulary.test.ts` holds this module equal to the Turtle.
 *
 * It imports nothing, so a bundler or a test runner can load it anywhere.
 */

/** A term, as `{ id }`, the shape a Linked namespace term has. */
export interface MotionTerm {
  readonly id: string;
}

/** The vocabulary's namespace (`@linked.cm/motion-ont`). */
export const MOTION_NS = 'https://linked.cm/ont/motion/';
/** Where the package's declared instances live: `${MOTION_INSTANCES}<kind>/<name>`. */
export const MOTION_INSTANCES = 'https://linked.cm/ont/motion/';
/** Earlier Linked vocabulary namespace (`dcterms:replaces`). */
export const FORMER_LINKED_MOTION_NS = 'https://vocab.linked.cm/motion#';
/** Earlier Linked instance base (`dcterms:replaces`). */
export const FORMER_LINKED_MOTION_INSTANCES = 'https://id.linked.cm/motion/';

const term = (local: string): MotionTerm => Object.freeze({ id: `${MOTION_NS}${local}` });

/** A term of the vocabulary by its local name. */
export const ns = (local: string): MotionTerm => term(local);

/* Classes — the between-thing is deliberately first-class. */
export const MotionTimeline = term('MotionTimeline');
export const MotionTrack = term('MotionTrack');
export const MotionKeyframe = term('MotionKeyframe');
export const MotionSegment = term('MotionSegment');
export const MotionStaggerSet = term('MotionStaggerSet');

/* Identity and ordered containment. */
export const nodeId = term('nodeId');
export const child = term('child');

/* Timeline. The axis lives HERE, never on a keyframe or a track. It says what
   it is — its use, the part of the value it moves, the tag it runs, its loop
   and what reduced motion does — by IRI, never by copying a declaration, and
   it never names a runtime. */
export const scope = term('scope');
export const use = term('use');
export const targetPart = term('targetPart');
export const preset = term('preset');
export const loop = term('loop');
export const reduced = term('reduced');
/** Who signed a Suppress. Only with a behaviour that requires a signature. */
export const reducedSignature = term('reducedSignature');
export const axis = term('axis');
export const durationMs = term('durationMs');
export const scrollStart = term('scrollStart');
export const scrollEnd = term('scrollEnd');
export const trigger = term('trigger');

/* Track. `targetPart` (above) names a part of the value it moves. */
export const targetNodeId = term('targetNodeId');
export const propertyShape = term('propertyShape');

/* Keyframe. Position is normalized whatever the timeline's axis. */
export const position = term('position');
export const value = term('value');
export const provenance = term('provenance');

/* Segment — an edge between two keyframes. */
export const fromKeyframe = term('fromKeyframe');
export const toKeyframe = term('toKeyframe');
export const interpolation = term('interpolation');
export const tweenPreset = term('tweenPreset');
export const springStiffness = term('springStiffness');
export const springDamping = term('springDamping');
export const springMass = term('springMass');
/* A declared feel by IRI; Custom is the segment's own `easing` (or its own spring). */
export const feel = term('feel');
export const easing = term('easing');

/* Stagger set. Member order is its ordered `child` list. */
export const delay = term('delay');

/* The trigger detail (optional on a timeline): what starts it, when more than
   a `trigger` token says. Events and conditions name what a host declares, by
   IRI; how they combine, whose event and the action are closed lists. New
   with the detail, so none has an earlier IRI. */
export const TriggerDetail = term('TriggerDetail');
export const TriggerCombination = term('TriggerCombination');
export const TriggerEvent = term('TriggerEvent');
export const TriggerCondition = term('TriggerCondition');
export const triggerDetail = term('triggerDetail');
export const startsWhen = term('startsWhen');
export const onlyIf = term('onlyIf');
export const triggerAction = term('triggerAction');
export const seekPosition = term('seekPosition');
export const combines = term('combines');
export const withinMs = term('withinMs');
export const combinationName = term('combinationName');
export const eventSource = term('eventSource');
export const listenTo = term('listenTo');
export const listenNodeId = term('listenNodeId');
export const conditionKind = term('conditionKind');
export const conditionValue = term('conditionValue');
export const eventCondition = term('eventCondition');

/** The trigger detail's node types. A combination's members are its ordered `child` list. */
export const MOTION_TRIGGER_NODE_TYPES = [TriggerDetail.id, TriggerCombination.id, TriggerEvent.id, TriggerCondition.id] as const;

/** The trigger detail's classes and properties, by local name (the Turtle's trigger-detail section). */
export const MOTION_TRIGGER_TERMS: readonly string[] = Object.freeze([
  'TriggerDetail', 'TriggerCombination', 'TriggerEvent', 'TriggerCondition',
  'triggerDetail', 'startsWhen', 'onlyIf', 'triggerAction', 'seekPosition', 'combines', 'withinMs',
  'combinationName', 'eventSource', 'listenTo', 'listenNodeId', 'conditionKind', 'conditionValue', 'eventCondition',
]);

/** The trigger detail shapes' node-shape IRIs. */
export const MOTION_TRIGGER_SHAPE_IRIS = Object.freeze({
  TriggerDetailShape: 'https://linked.cm/shape/motion/TriggerDetailShape',
  TriggerCombinationShape: 'https://linked.cm/shape/motion/TriggerCombinationShape',
  TriggerEventShape: 'https://linked.cm/shape/motion/TriggerEventShape',
  TriggerConditionShape: 'https://linked.cm/shape/motion/TriggerConditionShape',
});

/** The record's node types. */
export const MOTION_NODE_TYPES = [
  MotionTimeline.id,
  MotionTrack.id,
  MotionKeyframe.id,
  MotionSegment.id,
  MotionStaggerSet.id,
] as const;
export type MotionNodeType = (typeof MOTION_NODE_TYPES)[number];

/** Every class and property of the record, by local name (the Turtle's record section). */
export const MOTION_RECORD_TERMS: readonly string[] = Object.freeze([
  'MotionTimeline', 'MotionTrack', 'MotionKeyframe', 'MotionSegment', 'MotionStaggerSet',
  'nodeId', 'child', 'scope', 'use', 'targetPart', 'preset', 'loop', 'reduced', 'reducedSignature',
  'axis', 'durationMs', 'scrollStart', 'scrollEnd', 'trigger', 'targetNodeId', 'propertyShape',
  'position', 'value', 'provenance', 'fromKeyframe', 'toKeyframe', 'interpolation', 'tweenPreset',
  'springStiffness', 'springDamping', 'springMass', 'feel', 'easing', 'delay',
]);

/** The loops a record's `motion:loop` names (`motion-record.ttl`). */
export const MOTION_LOOPS = Object.freeze({
  loop: `${MOTION_INSTANCES}loop/loop`,
  backAndForth: `${MOTION_INSTANCES}loop/back-and-forth`,
  once: `${MOTION_INSTANCES}loop/once`,
});

/** The reduced behaviours a record's `motion:reduced` names (`motion-record.ttl`). */
export const MOTION_REDUCED = Object.freeze({
  same: `${MOTION_INSTANCES}reduced/same`,
  fadeOnly: `${MOTION_INSTANCES}reduced/fade-only`,
  instant: `${MOTION_INSTANCES}reduced/instant`,
  suppress: `${MOTION_INSTANCES}reduced/suppress`,
});

/** The record shapes' node-shape IRIs, as this package registers them. */
export const MOTION_SHAPE_IRIS = Object.freeze({
  MotionTimelineShape: 'https://linked.cm/shape/motion/MotionTimelineShape',
  MotionTrackShape: 'https://linked.cm/shape/motion/MotionTrackShape',
  MotionKeyframeShape: 'https://linked.cm/shape/motion/MotionKeyframeShape',
  MotionSegmentShape: 'https://linked.cm/shape/motion/MotionSegmentShape',
  MotionStaggerSetShape: 'https://linked.cm/shape/motion/MotionStaggerSetShape',
});

/**
 * Earlier Linked IRI → current IRI, for terms and instances migrated from
 * `https://vocab.linked.cm/motion#` and `https://id.linked.cm/motion/` to
 * `https://linked.cm/ont/motion/`. Host-specific legacy aliases belong in the
 * host itself.
 */
export const FORMER_RECORD_IRIS: ReadonlyMap<string, string> = new Map([
  ...[...MOTION_RECORD_TERMS, ...MOTION_TRIGGER_TERMS].map((local) => [`${FORMER_LINKED_MOTION_NS}${local}`, `${MOTION_NS}${local}`] as const),
  ...Object.values(MOTION_LOOPS).map((iri) => [`${FORMER_LINKED_MOTION_INSTANCES}loop/${iri.split('/').at(-1)}`, iri] as const),
  ...Object.values(MOTION_REDUCED).map((iri) => [`${FORMER_LINKED_MOTION_INSTANCES}reduced/${iri.split('/').at(-1)}`, iri] as const),
]);

/** All class and property local names defined by `@linked.cm/motion-ont`. */
export const MOTION_ONTOLOGY_TERMS: readonly string[] = Object.freeze(["ImportNeed","MotionCapability","MotionKeyframe","MotionLoop","MotionRecordToken","MotionRung","MotionRuntime","MotionRuntimeSetting","MotionSegment","MotionSite","MotionStaggerSet","MotionThreshold","MotionTimeline","MotionTrack","MotionTriggerGroup","PublishGate","ReducedMotionBehaviour","ToggleWords","TriggerCombination","TriggerCondition","TriggerDetail","TriggerDetailToken","TriggerEvent","adapterEntry","alwaysLoops","axis","blocksPublish","bundleKb","capability","child","choice","combinationName","combines","conditionKind","conditionValue","control","convertedBy","converterRole","cssRung","declaredByPackage","defaultValue","delay","detailField","detectImport","detectPackage","dial","direction","dischargedBy","durationMs","easing","elementBy","ends","eventCondition","eventSource","feel","floorRung","forcesRung","fromKeyframe","generatedPerPage","groupToken","highWord","hostMayOmit","importNeeds","importPattern","interpolation","iterationCount","lengthPath","lengthUnit","lengthWords","licence","listenNodeId","listenTo","loop","loopWhen","lowWord","max","min","noAdapterYet","nodeId","offWord","onWord","onlyIf","optionPath","optionValue","optionsAt","owedWhen","owesStillVersion","position","preset","propertyShape","provenance","providedBy","reading","readingId","readingPath","readingsNote","readingsSubject","receiver","recordField","recordToken","reduced","reducedMotionHandling","reducedMotionSource","reducedSignature","requiresSignature","runsAs","runtime","scope","scrollEnd","scrollStart","seekPosition","settingKey","shortName","siteKind","siteName","springDamping","springMass","springStiffness","startWhen","starts","startsWhen","step","targetNodeId","targetPart","testSignature","toKeyframe","transferKb","trigger","triggerAction","triggerDetail","tweenPreset","unit","use","value","withinMs","writtenPrecision"]);

/** All declared instance paths under `https://linked.cm/ont/motion/` replacing `https://id.linked.cm/motion/`. */
export const MOTION_INSTANCE_PATHS: readonly string[] = Object.freeze(["capability/camera-rig","capability/gesture-velocity","capability/interruptible","capability/layout-projection","capability/morph-target","capability/pointer-follow","capability/scene-3d-property","capability/scroll-linked","capability/sequencing","capability/skeletal-clip","capability/svg-path","capability/viewport-start","loop/back-and-forth","loop/loop","loop/once","publish-gate/still-version","record-token/axis-scroll","record-token/axis-time","record-token/interpolation-spring","record-token/interpolation-tween","record-token/provenance-ai","record-token/provenance-catalog","record-token/provenance-human","record-token/provenance-imported","record-token/trigger-on-enter-viewport","record-token/trigger-on-event","record-token/trigger-on-focus","record-token/trigger-on-hover","record-token/trigger-on-load","record-token/trigger-on-press","record-token/tween-role-gentle","record-token/tween-role-instant","record-token/tween-role-snappy","reduced/fade-only","reduced/instant","reduced/same","reduced/suppress","rung/css","rung/css-plus","rung/runtime","runtime/animejs","runtime/dotlottie","runtime/gsap","runtime/lenis","runtime/lottie-web","runtime/motion","runtime/react-spring-three","runtime/react-spring-web","runtime/rive","runtime/swiper","runtime/theatre","runtime/three","runtime/tsparticles","runtime/web-animations","setting/runtime","site/anime","site/dotlottie-player","site/frame-loop","site/gsap-draggable","site/gsap-timeline","site/gsap-tween","site/lenis","site/lottie-load","site/motion-animate","site/motion-element","site/r3f-frame","site/rive-player","site/swiper","site/swiper-element","site/tsparticles","site/waapi","threshold/gesture-driven","threshold/interruptible-mid-flight","threshold/layout-change-between-trees","threshold/more-than-two-steps","threshold/one-property-one-state-change","threshold/progress-tied-to-scroll","trigger-detail-token/action-pause","trigger-detail-token/action-play","trigger-detail-token/action-restart","trigger-detail-token/action-reverse","trigger-detail-token/action-seek","trigger-detail-token/action-toggle","trigger-detail-token/combines-all","trigger-detail-token/combines-any","trigger-detail-token/combines-none","trigger-detail-token/combines-sequence","trigger-detail-token/listen-node","trigger-detail-token/listen-page","trigger-detail-token/listen-parent","trigger-detail-token/listen-self","trigger-group/between","trigger-group/continuous","trigger-group/entrance","trigger-group/interaction","trigger-group/scroll","word/toggle"]);

/** The 18 declaration `sh:NodeShape` local names moved from `vocab.linked.cm/motion#` to `linked.cm/shape/motion/`. */
export const MOTION_DECLARATION_SHAPE_NAMES: readonly string[] = Object.freeze([
  'ImportNeedShape',
  'LoopWhenShape',
  'MotionCapabilityShape',
  'MotionDialShape',
  'MotionLoopShape',
  'MotionReadingShape',
  'MotionRecordTokenShape',
  'MotionRungShape',
  'MotionRuntimeSettingShape',
  'MotionRuntimeShape',
  'MotionSiteShape',
  'MotionThresholdShape',
  'MotionTriggerGroupShape',
  'PublishGateShape',
  'ReducedMotionBehaviourShape',
  'StartWhenShape',
  'ToggleWordsShape',
  'TriggerDetailTokenShape',
]);

/** Complete earlier Linked IRI -> current IRI map covering every term, instance, and moved declaration shape (`dcterms:replaces`). */
export const FORMER_LINKED_DECLARATION_IRIS: ReadonlyMap<string, string> = new Map([
  ...MOTION_ONTOLOGY_TERMS.map((local) => [`${FORMER_LINKED_MOTION_NS}${local}`, `${MOTION_NS}${local}`] as const),
  ...MOTION_INSTANCE_PATHS.map((p) => [`${FORMER_LINKED_MOTION_INSTANCES}${p}`, `${MOTION_INSTANCES}${p}`] as const),
  ...MOTION_DECLARATION_SHAPE_NAMES.map((local) => [`${FORMER_LINKED_MOTION_NS}${local}`, `https://linked.cm/shape/motion/${local}`] as const),
]);
