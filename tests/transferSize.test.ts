/**
 * Transfer size: what a page downloads for a runtime, gzipped
 * (`motion:transferKb`). `motion:bundleKb` is each runtime's own guard (ours
 * unminified, an adapter's minified with its library), so it is not one unit
 * across runtimes; `transferKb` is, because every runtime that declares it is
 * measured the same way: the page script for every kind it plays (without
 * the page's data), bundled and minified with esbuild (`--bundle --minify
 * --format=esm --platform=browser`), then gzipped at level 9 with Node's
 * zlib.
 *
 * The measurement needs esbuild (and, for an adapter, its library), which
 * this package does not install, so it runs where they are on disk: set
 * MOTION_ADAPTER_ESBUILD to an esbuild binary and MOTION_ADAPTER_NODE_MODULES
 * to a node_modules holding `framer-motion`. What always runs holds the
 * facts to each other.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { motionAdapter } from '../src/adapters/motion';
import { webAnimationsRuntime } from '../src/runtime';
import type { RuntimeMotion } from '../src/runtimeContract';
import { motionRuntimeVocabulary, playable, runtimesCovering } from '../src/runtimeVocabulary';

const runtimes = motionRuntimeVocabulary().runtimes;
const ours = runtimes.find((r) => r.adapter.kind === 'generated-per-page')!;
const motion = runtimes.find((r) => r.adapter.kind === 'module' && r.adapter.entry === '@linked.cm/motion/adapters/motion')!;

const motionOf = (over: Partial<RuntimeMotion>): RuntimeMotion => ({
  id: 'm', timelineId: 't', target: { kind: 'dom', selector: '.a' }, start: { kind: 'load' },
  durationMs: 200, delayMs: 0, iterations: 1, direction: 'normal',
  frames: [{ offset: 0, values: { opacity: '0' } }, { offset: 1, values: { opacity: '1' }, easing: { variable: '--motion-feel-smooth', fallback: 'ease' } }],
  reduced: { plays: false, keeps: [] }, needs: [], ...over,
});
const OURS_KINDS: readonly RuntimeMotion[] = [
  motionOf({ id: 'load' }),
  motionOf({ id: 'state', start: { kind: 'state', pseudoClass: ':hover' } }),
  motionOf({ id: 'view', start: { kind: 'in-view' } }),
  motionOf({ id: 'scroll', start: { kind: 'scroll', start: 'entry 0%', end: 'exit 100%', axis: 'inline' } }),
  motionOf({ id: 'loop', iterations: 'infinite', direction: 'alternate' }),
  motionOf({ id: 'follow', frames: [], follow: { lagMs: 120, easing: { css: 'linear' } } }),
];
const MOTION_KINDS: readonly RuntimeMotion[] = [
  ...OURS_KINDS,
  motionOf({ id: 'layout', frames: [], layout: { from: { width: '80px' }, to: { width: '240px' } } }),
];
/* The page's data out, an empty list in, so the bundle is the code alone. */
const codeOnly = (script: string) => `const motions = [];\n${script.replace(/const motions = [\s\S]*?\];\n/, '')}`;
const oursScript = () =>
  codeOnly(webAnimationsRuntime({ runtime: ours.iri, covers: ours.capabilities, header: '/* generated */', cleanupPrefix: '__motion:' }).pageScript('page', OURS_KINDS));
const motionScript = () =>
  codeOnly(motionAdapter({ runtime: motion.iri, covers: motion.capabilities, header: '/* generated */', cleanupPrefix: '__motion:', library: 'framer-motion' }).pageScript('page', MOTION_KINDS));

const gzipKb = (text: string | Buffer) => gzipSync(text, { level: 9 }).length / 1024;

describe('transfer size is one unit across runtimes', () => {
  it('every runtime with an adapter declares it, above zero and under its own bundle size', () => {
    for (const r of runtimes.filter(playable)) {
      expect(r.transferKb, r.iri).toBeGreaterThan(0);
      expect(r.transferKb!, r.iri).toBeLessThanOrEqual(r.bundleKb);
    }
  });

  it('runtimesCovering sorts by transfer size, not by each runtime\'s own bundle guard', () => {
    /* Swap the bundle guards: the order must not move, because transfer size decides. */
    const swapped = runtimes.map((r) =>
      r.iri === ours.iri ? { ...r, bundleKb: 999 } : r.iri === motion.iri ? { ...r, bundleKb: 1 } : r
    );
    const sequencing = 'https://linked.cm/ont/motion/capability/sequencing';
    expect(runtimesCovering([sequencing], swapped).map((r) => r.iri)).toEqual([ours.iri, motion.iri]);
  });

  it('a runtime may say a shorter name for a short place', () => {
    expect(motion.shortName).toBe('Motion');
    expect(ours.shortName).toBeUndefined();
  });

  it('a detection-only runtime declares none: it adds nothing to a page', () => {
    for (const r of runtimes.filter((r) => !playable(r))) expect(r.transferKb ?? 0, r.iri).toBe(0);
  });

  it('ours, gzipped even before minifying, is under twice its declared transfer size', () => {
    /* Minifying only shrinks it, so this bounds the fact from above without esbuild. */
    expect(gzipKb(oursScript())).toBeGreaterThan(ours.transferKb!);
    expect(gzipKb(oursScript())).toBeLessThanOrEqual(ours.transferKb! * 2);
  });

  const esbuild = process.env.MOTION_ADAPTER_ESBUILD;
  const nodeModules = process.env.MOTION_ADAPTER_NODE_MODULES;
  const measure = (name: string, script: string) => {
    const dir = mkdtempSync(join(tmpdir(), `motion-transfer-${name}-`));
    const entry = join(dir, `${name}.js`);
    const out = join(dir, `${name}.min.js`);
    writeFileSync(entry, script);
    execFileSync(esbuild!, [entry, '--bundle', '--minify', '--format=esm', '--platform=browser', `--outfile=${out}`, '--log-level=error'], {
      env: { ...process.env, ...(nodeModules ? { NODE_PATH: nodeModules } : {}) },
    });
    return gzipKb(readFileSync(out));
  };

  it.runIf(Boolean(esbuild))('measured: ours, minified and gzipped, is within its declared transfer size', () => {
    const kb = measure('ours', oursScript());
    expect(kb).toBeLessThanOrEqual(ours.transferKb!);
    expect(kb).toBeGreaterThan(ours.transferKb! - 0.2);
  });

  it.runIf(Boolean(esbuild && nodeModules && existsSync(join(nodeModules, 'framer-motion'))))(
    'measured: the Motion adapter with its library, minified and gzipped, is within its declared transfer size',
    () => {
      const kb = measure('motion', motionScript());
      expect(kb).toBeLessThanOrEqual(motion.transferKb!);
      expect(kb).toBeGreaterThan(motion.transferKb! - 0.5);
    }
  );
});
