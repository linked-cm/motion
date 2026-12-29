/**
 * Motion sites (`ontologies/motion-sites.ttl`): where a runtime's motion is
 * written in a project's code, the element it moves, what starts and ends it,
 * how long it runs, when it loops, and the values that shape it (its dials).
 *
 * A host that reads a project's source finds each declared site and reports
 * it; it never guesses what a library's call means. Other packages add sites
 * for their own runtimes the same way they add runtimes (`extensions`).
 *
 * Pure: parses Turtle, holds it to the shapes, returns frozen data.
 */
import type { Term } from 'n3';
import { checkDeclarations } from './declarationCheck.js';
import { motionDeclarationStore } from './declarations.js';
import { MOTION_ONTOLOGY_TTL } from '@linked.cm/motion-ont/turtle';
import { MOTION_RUNTIMES_TTL, MOTION_RUNGS_TTL, MOTION_SITES_TTL } from './turtle.js';
import { MOTION_NS } from './vocabulary.js';

const MOTION = MOTION_NS;
const SH = 'http://www.w3.org/ns/shacl#';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';

export type MotionSiteKind = 'call' | 'construct' | 'jsx' | 'hook' | 'frame-loop';

/** Which element a site moves. */
export type MotionSiteElement =
  | { readonly by: 'jsx' }
  | { readonly by: 'argument'; readonly index: number }
  | { readonly by: 'option'; readonly path: readonly string[] }
  | { readonly by: 'receiver' }
  | { readonly by: 'tag'; readonly name: string }
  | { readonly by: 'body' };

/** Where a site's options are. */
export type MotionSiteOptions =
  | { readonly at: 'argument'; readonly index: number }
  | { readonly at: 'last-object' }
  | { readonly at: 'props' }
  | { readonly at: 'none' };

export interface MotionDialDeclaration {
  /** Keys from the options object (`["transition", "stiffness"]`). */
  readonly path: readonly string[];
  readonly label: string;
  readonly unit?: string;
  readonly control: 'slider' | 'stepper' | 'toggle' | 'choice' | 'text';
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly choices?: readonly string[];
  /** The words at a slider's ends (Soft … Stiff), where the numbers alone say little. */
  readonly ends?: { readonly low: string; readonly high: string };
  /** The library's own value where the code writes none, as a person reads it (`100`, `power1.out`). */
  readonly defaultValue?: string;
  /** Its part in the site's reading converter (`stiffness`, `bounce` …), and the decimals a converted value gets. */
  readonly converterRole?: string;
  readonly writtenPrecision?: number;
  /** An on/off dial's words for `false` and `true` ("Off", "On"). */
  readonly toggle?: { readonly off: string; readonly on: string };
}

/** One way to read a motion's dynamics (a spring as Physics, or as Bounce + duration): the dials it shows. */
export interface MotionReadingDeclaration {
  readonly id: string;
  readonly label: string;
  readonly paths: readonly (readonly string[])[];
}

export interface MotionSiteDeclaration {
  readonly iri: string;
  readonly order: number;
  /** Its plain name ("Tween", "Rive file") — never the library's own call. */
  readonly name: string;
  /** The runtime it belongs to; absent: the project's own code (a frame loop). */
  readonly runtime?: string;
  readonly kind: MotionSiteKind;
  /** `gsap.to`, `*.animate`, `motion.*`, `Rive`, `useFrame`. */
  readonly names: readonly string[];
  /** A method only on values this call made (`gsap.timeline`). */
  readonly receiver?: string;
  readonly element: MotionSiteElement;
  readonly options: MotionSiteOptions;
  readonly starts: string;
  readonly ends: string;
  /** An option that starts it otherwise (`whileHover`), first that holds wins. */
  readonly startWhen: readonly {
    readonly path: readonly string[];
    readonly starts: string;
    readonly ends: string;
    /** Its length in words for that start, options' values in braces (`{scrollTrigger.start}`). */
    readonly lengthWords?: string;
  }[];
  readonly length?: { readonly path: readonly string[]; readonly unit: 's' | 'ms' };
  readonly lengthWords?: string;
  readonly loopWhen: readonly { readonly path: readonly string[]; readonly value: string }[];
  readonly alwaysLoops: boolean;
  readonly dials: readonly MotionDialDeclaration[];
  /** Two or more ways to read the same dynamics, in order; empty where the site has one. */
  readonly readings: readonly MotionReadingDeclaration[];
  /** What the reading switch means ("two ways to read the same spring"). */
  readonly readingsNote?: string;
  /** What the readings read ("Spring"). */
  readonly readingsSubject?: string;
  /** The converter that rewrites one reading as the other (`motion-spring`). */
  readonly convertedBy?: 'motion-spring';
}

export class MotionSiteDeclarationError extends Error {}

const pathOf = (text: string): readonly string[] => (text ? text.split('.') : []);

function elementOf(text: string): MotionSiteElement | undefined {
  if (text === 'jsx' || text === 'receiver' || text === 'body') return { by: text };
  const [head, rest] = [text.slice(0, text.indexOf(':')), text.slice(text.indexOf(':') + 1)];
  if (head === 'argument' && /^\d+$/.test(rest)) return { by: 'argument', index: Number(rest) };
  if (head === 'option' && rest) return { by: 'option', path: pathOf(rest) };
  if (head === 'tag' && rest) return { by: 'tag', name: rest };
  return undefined;
}

function optionsOf(text: string | undefined): MotionSiteOptions | undefined {
  if (text === undefined) return { at: 'none' };
  if (text === 'last-object' || text === 'props') return { at: text };
  const match = /^argument:(\d+)$/.exec(text);
  return match ? { at: 'argument', index: Number(match[1]) } : undefined;
}

/** The declared sites, with whatever admitted packages add (`extensions`), held to the shapes. */
export function parseMotionSites(
  sources: { readonly extensions?: readonly string[]; readonly label?: string } = {}
): readonly MotionSiteDeclaration[] {
  const shapes = motionDeclarationStore(MOTION_SITES_TTL);
  const store = motionDeclarationStore(
    ...new Set([MOTION_ONTOLOGY_TTL, MOTION_RUNGS_TTL, MOTION_RUNTIMES_TTL, MOTION_SITES_TTL, ...(sources.extensions ?? [])])
  );
  const reasons = checkDeclarations(store, shapes).map((p) => `${p.focus}${p.path ? ` ${p.path}` : ''} ${p.message}`);
  const all = (subject: Term | string, predicate: string) => store.getObjects(subject as never, predicate, null);
  const one = (subject: Term | string, predicate: string) => all(subject, predicate)[0];
  const english = (subject: Term, predicate: string) => {
    const values = all(subject, predicate);
    return (values.find((v) => (v as { language?: string }).language === 'en') ?? values[0])?.value ?? '';
  };
  const number = (subject: Term, predicate: string) => {
    const value = one(subject, predicate)?.value;
    return value === undefined ? undefined : Number(value);
  };
  /* The vocabulary's words for an on/off dial (`mword:toggle`), where a dial does not say its own. */
  const toggleWords = store.getSubjects(`${RDF}type`, `${MOTION}ToggleWords`, null)[0];
  const sites = store.getSubjects(`${RDF}type`, `${MOTION}MotionSite`, null).map((s): MotionSiteDeclaration => {
    const kind = one(s, `${MOTION}siteKind`)?.value as MotionSiteKind;
    const element = elementOf(one(s, `${MOTION}elementBy`)?.value ?? '');
    const options = optionsOf(one(s, `${MOTION}optionsAt`)?.value);
    if (!element) reasons.push(`${s.value} motion:elementBy is not one of jsx, argument:N, option:PATH, receiver, tag:NAME, body`);
    if (!options) reasons.push(`${s.value} motion:optionsAt is not one of argument:N, last-object, props`);
    if (element?.by === 'jsx' && kind !== 'jsx') reasons.push(`${s.value} finds its element by "jsx" but is not a jsx site`);
    const lengthPath = one(s, `${MOTION}lengthPath`)?.value;
    const lengthUnit = one(s, `${MOTION}lengthUnit`)?.value as 's' | 'ms' | undefined;
    if (lengthPath && !lengthUnit) reasons.push(`${s.value} has a motion:lengthPath and so a motion:lengthUnit`);
    const runtime = one(s, `${MOTION}runtime`)?.value;
    const receiver = one(s, `${MOTION}receiver`)?.value;
    const lengthWords = english(s, `${MOTION}lengthWords`);
    return {
      iri: s.value,
      order: number(s, `${SH}order`) ?? 0,
      name: english(s, `${SH}name`),
      ...(runtime ? { runtime } : {}),
      kind,
      names: all(s, `${MOTION}siteName`).map((n) => n.value).sort(),
      ...(receiver ? { receiver } : {}),
      element: element ?? { by: 'body' },
      options: options ?? { at: 'none' },
      starts: english(s, `${MOTION}starts`),
      ends: english(s, `${MOTION}ends`),
      startWhen: all(s, `${MOTION}startWhen`).map((w) => {
        const words = english(w, `${MOTION}lengthWords`);
        return {
          path: pathOf(one(w, `${MOTION}optionPath`)?.value ?? ''),
          starts: english(w, `${MOTION}starts`),
          ends: english(w, `${MOTION}ends`),
          ...(words ? { lengthWords: words } : {}),
        };
      }),
      ...(lengthPath && lengthUnit ? { length: { path: pathOf(lengthPath), unit: lengthUnit } } : {}),
      ...(lengthWords ? { lengthWords } : {}),
      loopWhen: all(s, `${MOTION}loopWhen`).map((w) => ({
        path: pathOf(one(w, `${MOTION}optionPath`)?.value ?? ''),
        value: one(w, `${MOTION}optionValue`)?.value ?? '',
      })),
      alwaysLoops: one(s, `${MOTION}alwaysLoops`)?.value === 'true',
      dials: all(s, `${MOTION}dial`)
        .map((d): MotionDialDeclaration => {
          const unit = one(d, `${MOTION}unit`)?.value;
          const min = number(d, `${MOTION}min`);
          const max = number(d, `${MOTION}max`);
          const step = number(d, `${MOTION}step`);
          const choices = all(d, `${MOTION}choice`).map((c) => c.value);
          const low = english(d, `${MOTION}lowWord`);
          const high = english(d, `${MOTION}highWord`);
          const defaultValue = one(d, `${MOTION}defaultValue`)?.value;
          const control = one(d, `${MOTION}control`)?.value as MotionDialDeclaration['control'];
          const off = english(d, `${MOTION}offWord`) || (toggleWords ? english(toggleWords, `${MOTION}offWord`) : '');
          const on = english(d, `${MOTION}onWord`) || (toggleWords ? english(toggleWords, `${MOTION}onWord`) : '');
          const optionPathRaw = one(d, `${MOTION}optionPath`)?.value ?? '';
          const optionPath = pathOf(optionPathRaw);
          if (optionPath.some((seg) => seg === '__proto__' || seg === 'constructor' || seg === 'prototype')) {
            reasons.push(`${s.value} dial optionPath "${optionPathRaw}" uses a forbidden property name`);
          }
          if (min !== undefined && max !== undefined && (!Number.isFinite(min) || !Number.isFinite(max) || min > max)) {
            reasons.push(`${s.value} dial "${optionPathRaw}" must have finite min <= max`);
          }
          if (step !== undefined && (!Number.isFinite(step) || step <= 0)) {
            reasons.push(`${s.value} dial "${optionPathRaw}" must have a positive finite step`);
          }
          return {
            path: optionPath,
            label: english(d, `${SH}name`),
            control: one(d, `${MOTION}control`)?.value as MotionDialDeclaration['control'],
            ...(unit ? { unit } : {}),
            ...(min !== undefined ? { min } : {}),
            ...(max !== undefined ? { max } : {}),
            ...(step !== undefined ? { step } : {}),
            ...(choices.length ? { choices } : {}),
            ...(low && high ? { ends: { low, high } } : {}),
            ...(defaultValue !== undefined ? { defaultValue } : {}),
            ...(control === 'toggle' && off && on ? { toggle: { off, on } } : {}),
            ...(one(d, `${MOTION}converterRole`) ? { converterRole: one(d, `${MOTION}converterRole`)!.value } : {}),
            ...(number(d, `${MOTION}writtenPrecision`) !== undefined ? { writtenPrecision: number(d, `${MOTION}writtenPrecision`)! } : {}),
          };
        })
        .sort((a, b) => a.path.join('.').localeCompare(b.path.join('.'))),
      readings: all(s, `${MOTION}reading`)
        .map((r) => ({
          order: number(r, `${SH}order`) ?? 0,
          id: one(r, `${MOTION}readingId`)?.value ?? '',
          label: english(r, `${SH}name`),
          paths: all(r, `${MOTION}readingPath`).map((p) => pathOf(p.value)),
        }))
        .sort((a, b) => a.order - b.order)
        .map(({ id, label, paths }) => ({ id, label, paths })),
      ...(english(s, `${MOTION}readingsNote`) ? { readingsNote: english(s, `${MOTION}readingsNote`) } : {}),
      ...(english(s, `${MOTION}readingsSubject`) ? { readingsSubject: english(s, `${MOTION}readingsSubject`) } : {}),
      ...(one(s, `${MOTION}convertedBy`)?.value === 'motion-spring' ? { convertedBy: 'motion-spring' as const } : {}),
    };
  });
  for (const site of sites) {
    if (site.readings.length === 1) reasons.push(`${site.iri} declares one reading; a reading switch needs two`);
    const dialPaths = new Set(site.dials.map((d) => d.path.join('.')));
    for (const reading of site.readings)
      for (const path of reading.paths)
        if (!dialPaths.has(path.join('.'))) reasons.push(`${site.iri} reading "${reading.id}" shows ${path.join('.')}, which is not one of its dials`);
  }
  if (!sites.length) reasons.push('no motion:MotionSite is declared');
  if (reasons.length) throw new MotionSiteDeclarationError(`${sources.label ?? 'motion-sites.ttl'}: ${reasons.join('; ')}`);
  return Object.freeze(sites.sort((a, b) => a.order - b.order || a.iri.localeCompare(b.iri)));
}

let declaredSites: readonly MotionSiteDeclaration[] | null = null;

/** The package's own sites, read once. */
export const motionSiteVocabulary = (): readonly MotionSiteDeclaration[] => (declaredSites ??= parseMotionSites());
