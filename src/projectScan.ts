/**
 * The project scan ("measure first"): given what a project
 * depends on and imports, which declared motion runtimes it already uses, and
 * which of its rung-3 needs the runtimes we can play do not cover.
 *
 * It reads only declared detection facts (`motion:detectPackage`,
 * `motion:detectImport`, `motion:importNeeds`), so a package that declares a
 * runtime is detected the same way as the built-in catalog. It is the
 * measurement for picking the first adapter: count, across projects, the
 * needs no playable runtime covers and the library that would. It is not
 * wired into any UI.
 *
 * Pure.
 */
import type { MotionRuntimeDeclaration, MotionRuntimeVocabulary } from './runtimeVocabulary.js';
import { playable } from './runtimeVocabulary.js';

/** One import in a project's source: its module specifier and the names it takes. */
export interface ProjectImport {
  readonly specifier: string;
  readonly names?: readonly string[];
}

export interface ProjectMotionSources {
  /** The project's dependencies (package.json's dependencies and devDependencies), by name. */
  readonly dependencies: readonly string[];
  readonly imports: readonly ProjectImport[];
  /** The rung-3 needs its motion records already have (capability IRIs), where known. */
  readonly recordNeeds?: readonly string[];
}

export interface DetectedRuntime {
  readonly runtime: MotionRuntimeDeclaration;
  /** The dependencies that found it. */
  readonly packages: readonly string[];
  /** The import patterns the project uses, with how many imports match each. */
  readonly imports: readonly { readonly pattern: string; readonly count: number }[];
  /** Whether a declared adapter can play it, or it is detection only (From code). */
  readonly playable: boolean;
}

export interface UncoveredNeed {
  /** The capability IRI. */
  readonly capability: string;
  /** How many of the project's imports imply it (and 1 for a record that needs it). */
  readonly count: number;
  /** Where it came from: the import patterns and/or the record. */
  readonly from: readonly string[];
  /** The detected runtimes whose declared capabilities would cover it. */
  readonly coveredBy: readonly string[];
}

export interface ProjectMotionScan {
  readonly detected: readonly DetectedRuntime[];
  /** Rung-3 needs no runtime we can play covers, most-needed first. */
  readonly uncovered: readonly UncoveredNeed[];
}

/** Does an import match a declared pattern: the module, a subpath of it, or a name it takes? */
export const importMatches = (pattern: string, entry: ProjectImport): boolean =>
  entry.specifier === pattern || entry.specifier.startsWith(`${pattern}/`) || (entry.names ?? []).includes(pattern);

/**
 * Scan a project against the declared runtimes. `playing` are the runtimes
 * whose adapters the host can actually run (default: every playable one).
 */
export function scanProjectMotion(
  project: ProjectMotionSources,
  vocabulary: MotionRuntimeVocabulary,
  playing: readonly MotionRuntimeDeclaration[] = vocabulary.runtimes.filter(playable)
): ProjectMotionScan {
  const dependencies = new Set(project.dependencies);
  const detected: DetectedRuntime[] = [];
  const needs = new Map<string, { count: number; from: Set<string> }>();
  const need = (capability: string, from: string, count = 1) => {
    const entry = needs.get(capability) ?? { count: 0, from: new Set<string>() };
    entry.count += count;
    entry.from.add(from);
    needs.set(capability, entry);
  };
  for (const runtime of vocabulary.runtimes) {
    const detection = runtime.detection;
    if (!detection) continue;
    const packages = detection.packageNames.filter((p) => dependencies.has(p));
    const imports = detection.imports
      .map((pattern) => ({ pattern, count: project.imports.filter((i) => importMatches(pattern, i)).length }))
      .filter((i) => i.count > 0);
    if (!packages.length && !imports.length) continue;
    detected.push({ runtime, packages, imports, playable: playable(runtime) });
    for (const implied of detection.importNeeds) {
      const count = project.imports.filter((i) => importMatches(implied.pattern, i)).length;
      if (count) need(implied.capability, implied.pattern, count);
    }
  }
  for (const capability of project.recordNeeds ?? []) need(capability, 'record');

  const covered = (capability: string) => playing.some((r) => r.capabilities.has(capability));
  const uncovered = [...needs]
    .filter(([capability]) => !covered(capability) && !vocabulary.capabilityByIri.get(capability)?.cssRung)
    .map(([capability, { count, from }]): UncoveredNeed => ({
      capability,
      count,
      from: [...from].sort(),
      coveredBy: detected.filter((d) => d.runtime.capabilities.has(capability)).map((d) => d.runtime.iri),
    }))
    .sort((a, b) => b.count - a.count || a.capability.localeCompare(b.capability));
  return { detected, uncovered };
}
