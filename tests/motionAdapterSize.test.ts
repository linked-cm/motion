/**
 * The Motion adapter's size guard. Its `motion:bundleKb` is measured, not
 * guessed: the page script for every kind it plays (without the page's
 * data), bundled and minified with esbuild against the library
 * (`--bundle --minify --format=esm --platform=browser`). That needs the
 * library, which this package does not install, so the measurement runs
 * where one is on disk: set MOTION_ADAPTER_NODE_MODULES to a node_modules
 * holding `framer-motion` (or `motion`) and MOTION_ADAPTER_ESBUILD to an
 * esbuild binary. What always runs holds the script to what was measured:
 * the library names it imports, and its own code's size.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { libraryImportsFor, MOTION_LIBRARY_IMPORTS, motionAdapter } from '../src/adapters/motion';
import type { RuntimeMotion } from '../src/runtimeContract';
import { motionRuntimeVocabulary } from '../src/runtimeVocabulary';

const declared = motionRuntimeVocabulary().runtimes.find((r) => r.adapter.kind === 'module' && r.adapter.entry === '@linked.cm/motion/adapters/motion')!;
const motionOf = (over: Partial<RuntimeMotion>): RuntimeMotion => ({
  id: 'm', timelineId: 't', target: { kind: 'dom', selector: '.a' }, start: { kind: 'load' },
  durationMs: 200, delayMs: 0, iterations: 1, direction: 'normal',
  frames: [{ offset: 0, values: { opacity: '0' } }, { offset: 1, values: { opacity: '1' }, easing: { variable: '--motion-feel-smooth', fallback: 'ease' } }],
  reduced: { plays: false, keeps: [] }, needs: [], ...over,
});
/** Every kind it plays: what the measurement bundles. */
export const EVERY_KIND: readonly RuntimeMotion[] = [
  motionOf({ id: 'load' }),
  motionOf({ id: 'state', start: { kind: 'state', pseudoClass: ':hover' } }),
  motionOf({ id: 'view', start: { kind: 'in-view' } }),
  motionOf({ id: 'scroll', start: { kind: 'scroll', start: 'entry 0%', end: 'exit 100%', axis: 'inline' } }),
  motionOf({ id: 'loop', iterations: 'infinite', direction: 'alternate' }),
  motionOf({ id: 'follow', frames: [], follow: { lagMs: 120, easing: { css: 'linear' } } }),
  motionOf({ id: 'layout', frames: [], layout: { from: { width: '80px' }, to: { width: '240px' } } }),
];
const adapter = motionAdapter({ runtime: declared.iri, covers: declared.capabilities, header: '/* generated */', cleanupPrefix: '__motion:', library: 'framer-motion' });
const withoutData = (script: string) => script.replace(/const motions = [\s\S]*?\];\n/, '');

describe('the Motion adapter stays its measured size', () => {
  it('is declared with an adapter entry, an MIT licence and a measured, non-zero size', () => {
    expect(declared.iri).toBe('https://linked.cm/ont/motion/runtime/motion');
    expect(declared.licence).toBe('MIT');
    expect(declared.bundleKb).toBeGreaterThan(0);
  });

  it('the page for every kind imports every name that was measured, and nothing else', () => {
    expect(libraryImportsFor(EVERY_KIND)).toEqual([...MOTION_LIBRARY_IMPORTS]);
    const imports = adapter.pageScript('page', EVERY_KIND).split('\n').filter((l) => l.startsWith('import '));
    expect(imports).toEqual([`import { ${MOTION_LIBRARY_IMPORTS.join(', ')} } from "framer-motion/dom";`]);
  });

  it('its own code, without the data, stays under 12 KB unminified (5.5 KB of the measured bundle)', () => {
    expect(withoutData(adapter.pageScript('page', EVERY_KIND)).length / 1024).toBeLessThanOrEqual(12);
  });

  const nodeModules = process.env.MOTION_ADAPTER_NODE_MODULES;
  const esbuild = process.env.MOTION_ADAPTER_ESBUILD;
  it.runIf(Boolean(nodeModules && esbuild && existsSync(join(nodeModules, 'framer-motion'))))(
    'measured: the page for every kind, bundled and minified with the library, is within its declared KB',
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'motion-adapter-size-'));
      const entry = join(dir, 'page.motion.js');
      const out = join(dir, 'page.min.js');
      writeFileSync(entry, withoutData(adapter.pageScript('page', EVERY_KIND)).replace('const config', 'const motions = [];\nconst config'));
      execFileSync(esbuild!, [entry, '--bundle', '--minify', '--format=esm', '--platform=browser', `--outfile=${out}`, '--log-level=error'], {
        env: { ...process.env, NODE_PATH: nodeModules! },
      });
      const kb = statSync(out).size / 1024;
      /* Within the declared size, and not far under it: the fact stays the measurement. */
      expect(kb).toBeLessThanOrEqual(declared.bundleKb);
      expect(kb).toBeGreaterThan(declared.bundleKb - 2);
    }
  );
});
