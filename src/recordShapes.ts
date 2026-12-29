/**
 * The five authored-motion SHACL shapes (`@linked.cm/motion/shapes`),
 * registered in this package (`./package.ts`), so a host that imports this
 * module has them with this package's identifiers
 * (`@linked.cm/motion:MotionTimelineShape`, …). A project that stored them
 * under an earlier identifier is migrated (`./migration.ts`).
 *
 * These validate stored user content. They do not decide whether a track is
 * offered: that is the host's. Ordered containment is the record document's
 * `motion:child` list. The closed token lists (`sh:in`) are the package's
 * own (`motion-record.ttl`). The IRI-valued fields (use, tag, feel, loop,
 * reduced behaviour) are checked by the host's record validator, because a
 * project or package may add feels and tags of its own.
 */
import { xsd } from '@_linked/core/ontologies/xsd';
import { literalProperty, objectProperty } from '@_linked/core/shapes/SHACL';
import { Shape } from '@_linked/core/shapes/Shape';
import { linkedShape } from './package.js';
import { motionRecordTokenLists, triggerDetailTokens } from './recordTokens.js';
import * as motion from './vocabulary.js';

const TOKENS = motionRecordTokenLists();
const DETAIL = triggerDetailTokens();

/* Each shape names itself: a bundler that renames a class must not move its IRI. */
@linkedShape({ name: 'MotionKeyframeShape' })
export class MotionKeyframeShape extends Shape {
  static targetClass = motion.MotionKeyframe;

  @literalProperty({
    path: motion.nodeId,
    datatype: xsd.string,
    required: true,
    maxCount: 1,
  })
  get nodeId(): string {
    return '';
  }

  @literalProperty({
    path: motion.position,
    datatype: xsd.decimal,
    minInclusive: 0,
    maxInclusive: 1,
    required: true,
    maxCount: 1,
  })
  get position(): number {
    return 0;
  }

  @literalProperty({
    path: motion.value,
    datatype: xsd.string,
    required: true,
    maxCount: 1,
  })
  get value(): string {
    return '';
  }

  @literalProperty({
    path: motion.provenance,
    datatype: xsd.string,
    in: [...TOKENS.provenance],
    required: true,
    maxCount: 1,
  })
  get provenance(): string {
    return '';
  }
}

@linkedShape({ name: 'MotionSegmentShape' })
export class MotionSegmentShape extends Shape {
  static targetClass = motion.MotionSegment;

  @literalProperty({
    path: motion.nodeId,
    datatype: xsd.string,
    required: true,
    maxCount: 1,
  })
  get nodeId(): string {
    return '';
  }

  @objectProperty({
    path: motion.fromKeyframe,
    shape: MotionKeyframeShape,
    required: true,
    maxCount: 1,
  })
  get fromKeyframe() {
    return undefined as any;
  }

  @objectProperty({
    path: motion.toKeyframe,
    shape: MotionKeyframeShape,
    required: true,
    maxCount: 1,
  })
  get toKeyframe() {
    return undefined as any;
  }

  @literalProperty({
    path: motion.interpolation,
    datatype: xsd.string,
    in: [...TOKENS.interpolations],
    required: true,
    maxCount: 1,
  })
  get interpolation(): string {
    return '';
  }

  @literalProperty({
    path: motion.tweenPreset,
    datatype: xsd.string,
    in: [...TOKENS.tweenRoles],
    maxCount: 1,
  })
  get tweenPreset(): string {
    return '';
  }

  @literalProperty({
    path: motion.springStiffness,
    datatype: xsd.decimal,
    minInclusive: 0,
    maxCount: 1,
  })
  get springStiffness(): number {
    return 0;
  }

  @literalProperty({
    path: motion.springDamping,
    datatype: xsd.decimal,
    minInclusive: 0,
    maxCount: 1,
  })
  get springDamping(): number {
    return 0;
  }

  @literalProperty({
    path: motion.springMass,
    datatype: xsd.decimal,
    minInclusive: 0,
    maxCount: 1,
  })
  get springMass(): number {
    return 0;
  }

  /** A declared feel (declared by the host, built-in or the project's). */
  @objectProperty({ path: motion.feel, maxCount: 1 })
  get feel() {
    return undefined as any;
  }

  /** Custom: the segment's own curve, in place of a feel. */
  @literalProperty({ path: motion.easing, datatype: xsd.string, maxCount: 1 })
  get easing(): string {
    return '';
  }
}

@linkedShape({ name: 'MotionTrackShape' })
export class MotionTrackShape extends Shape {
  static targetClass = motion.MotionTrack;

  @literalProperty({
    path: motion.nodeId,
    datatype: xsd.string,
    required: true,
    maxCount: 1,
  })
  get nodeId(): string {
    return '';
  }

  @literalProperty({
    path: motion.targetNodeId,
    datatype: xsd.string,
    required: true,
    maxCount: 1,
  })
  get targetNodeId(): string {
    return '';
  }

  @objectProperty({ path: motion.propertyShape, required: true, maxCount: 1 })
  get propertyShape() {
    return undefined as any;
  }

  /** A part of the value it moves — `mesh-point/2`. */
  @literalProperty({ path: motion.targetPart, datatype: xsd.string, maxCount: 1 })
  get targetPart(): string {
    return '';
  }

  @objectProperty({ path: motion.child })
  get children() {
    return undefined as any;
  }
}

@linkedShape({ name: 'MotionStaggerSetShape' })
export class MotionStaggerSetShape extends Shape {
  static targetClass = motion.MotionStaggerSet;

  @literalProperty({
    path: motion.nodeId,
    datatype: xsd.string,
    required: true,
    maxCount: 1,
  })
  get nodeId(): string {
    return '';
  }

  @literalProperty({
    path: motion.delay,
    datatype: xsd.decimal,
    minInclusive: 0,
    maxInclusive: 1,
    required: true,
    maxCount: 1,
  })
  get delay(): number {
    return 0;
  }

  @objectProperty({ path: motion.child, shape: MotionTrackShape })
  get tracks() {
    return undefined as any;
  }
}

/* ── The trigger detail ────────────────────────────────────────────────────
   Optional on a timeline. Events and conditions name a host's declarations
   by IRI (checked by the host, as feels and tags are); how they combine,
   whose event and the action are the record's own closed lists. */

@linkedShape({ name: 'TriggerConditionShape' })
export class TriggerConditionShape extends Shape {
  static targetClass = motion.TriggerCondition;

  @literalProperty({ path: motion.nodeId, datatype: xsd.string, required: true, maxCount: 1 })
  get nodeId(): string {
    return '';
  }

  /** The condition, by the IRI a host declares it under. */
  @objectProperty({ path: motion.conditionKind, required: true, maxCount: 1 })
  get conditionKind() {
    return undefined as any;
  }

  /** Its value, one item each, in order ("Phone", "Tablet"; "Enter"). */
  @literalProperty({ path: motion.conditionValue, datatype: xsd.string })
  get conditionValue(): string {
    return '';
  }
}

@linkedShape({ name: 'TriggerEventShape' })
export class TriggerEventShape extends Shape {
  static targetClass = motion.TriggerEvent;

  @literalProperty({ path: motion.nodeId, datatype: xsd.string, required: true, maxCount: 1 })
  get nodeId(): string {
    return '';
  }

  /** The event, by the IRI a host declares it under. */
  @objectProperty({ path: motion.eventSource, required: true, maxCount: 1 })
  get eventSource() {
    return undefined as any;
  }

  @literalProperty({ path: motion.listenTo, datatype: xsd.string, in: [...DETAIL.listenTo], required: true, maxCount: 1 })
  get listenTo(): string {
    return '';
  }

  /** With `listenTo` "node": the node whose event it is. */
  @literalProperty({ path: motion.listenNodeId, datatype: xsd.string, maxCount: 1 })
  get listenNodeId(): string {
    return '';
  }

  /** Conditions on the event itself: which key. */
  @objectProperty({ path: motion.eventCondition, shape: TriggerConditionShape })
  get eventCondition() {
    return undefined as any;
  }
}

@linkedShape({ name: 'TriggerCombinationShape' })
export class TriggerCombinationShape extends Shape {
  static targetClass = motion.TriggerCombination;

  @literalProperty({ path: motion.nodeId, datatype: xsd.string, required: true, maxCount: 1 })
  get nodeId(): string {
    return '';
  }

  @literalProperty({ path: motion.combines, datatype: xsd.string, in: [...DETAIL.combines], required: true, maxCount: 1 })
  get combines(): string {
    return '';
  }

  /** A sequence's window. */
  @literalProperty({ path: motion.withinMs, datatype: xsd.integer, minInclusive: 0, maxCount: 1 })
  get withinMs(): number {
    return 0;
  }

  @literalProperty({ path: motion.combinationName, datatype: xsd.string, maxCount: 1 })
  get combinationName(): string {
    return '';
  }

  /** Its members, in order: events, conditions, or combinations. */
  @objectProperty({ path: motion.child })
  get children() {
    return undefined as any;
  }
}

@linkedShape({ name: 'TriggerDetailShape' })
export class TriggerDetailShape extends Shape {
  static targetClass = motion.TriggerDetail;

  @literalProperty({ path: motion.nodeId, datatype: xsd.string, required: true, maxCount: 1 })
  get nodeId(): string {
    return '';
  }

  @objectProperty({ path: motion.startsWhen, shape: TriggerCombinationShape, required: true, maxCount: 1 })
  get startsWhen() {
    return undefined as any;
  }

  @objectProperty({ path: motion.onlyIf, shape: TriggerCombinationShape, maxCount: 1 })
  get onlyIf() {
    return undefined as any;
  }

  @literalProperty({ path: motion.triggerAction, datatype: xsd.string, in: [...DETAIL.actions], required: true, maxCount: 1 })
  get triggerAction(): string {
    return '';
  }

  /** With the action "seek": where it goes, 0–1. */
  @literalProperty({ path: motion.seekPosition, datatype: xsd.decimal, minInclusive: 0, maxInclusive: 1, maxCount: 1 })
  get seekPosition(): number {
    return 0;
  }
}

@linkedShape({ name: 'MotionTimelineShape' })
export class MotionTimelineShape extends Shape {
  static targetClass = motion.MotionTimeline;

  @literalProperty({
    path: motion.nodeId,
    datatype: xsd.string,
    required: true,
    maxCount: 1,
  })
  get nodeId(): string {
    return '';
  }

  @literalProperty({
    path: motion.scope,
    datatype: xsd.string,
    required: true,
    maxCount: 1,
  })
  get scope(): string {
    return '';
  }

  /** The use it is (declared by the host) — with `scope`, its address. */
  @objectProperty({ path: motion.use, maxCount: 1 })
  get use() {
    return undefined as any;
  }

  /** The part of the value its address names — `mesh-point/2`. */
  @literalProperty({ path: motion.targetPart, datatype: xsd.string, maxCount: 1 })
  get targetPart(): string {
    return '';
  }

  /** The tag it runs (declared by the host), until a track is edited. */
  @objectProperty({ path: motion.preset, maxCount: 1 })
  get preset() {
    return undefined as any;
  }

  /** How it repeats (`motion:MotionLoop`); absent, it plays once. */
  @objectProperty({ path: motion.loop, maxCount: 1 })
  get loop() {
    return undefined as any;
  }

  /** What reduced motion does (`motion:ReducedMotionBehaviour`). */
  @objectProperty({ path: motion.reduced, maxCount: 1 })
  get reduced() {
    return undefined as any;
  }

  /** The signature a Suppress carries, as the ledger holds it. */
  @literalProperty({ path: motion.reducedSignature, datatype: xsd.string, maxCount: 1 })
  get reducedSignature(): string {
    return '';
  }

  @literalProperty({
    path: motion.axis,
    datatype: xsd.string,
    in: [...TOKENS.axes],
    required: true,
    maxCount: 1,
  })
  get axis(): string {
    return '';
  }

  @literalProperty({
    path: motion.durationMs,
    datatype: xsd.integer,
    minInclusive: 0,
    maxCount: 1,
  })
  get durationMs(): number {
    return 0;
  }

  @literalProperty({
    path: motion.scrollStart,
    datatype: xsd.string,
    maxCount: 1,
  })
  get scrollStart(): string {
    return '';
  }

  @literalProperty({
    path: motion.scrollEnd,
    datatype: xsd.string,
    maxCount: 1,
  })
  get scrollEnd(): string {
    return '';
  }

  @literalProperty({
    path: motion.trigger,
    datatype: xsd.string,
    in: [...TOKENS.triggers],
    required: true,
    maxCount: 1,
  })
  get trigger(): string {
    return '';
  }

  /** What starts it, when more than the trigger token says ("on-event"). */
  @objectProperty({ path: motion.triggerDetail, shape: TriggerDetailShape, maxCount: 1 })
  get triggerDetail() {
    return undefined as any;
  }

  @objectProperty({ path: motion.child })
  get children() {
    return undefined as any;
  }
}

export const MOTION_SHAPES = [
  MotionTimelineShape,
  MotionTrackShape,
  MotionKeyframeShape,
  MotionSegmentShape,
  MotionStaggerSetShape,
] as const;

/** The trigger detail's shapes, kept apart from the five record shapes: older hosts read only those. */
export const MOTION_TRIGGER_SHAPES = [TriggerDetailShape, TriggerCombinationShape, TriggerEventShape, TriggerConditionShape] as const;
