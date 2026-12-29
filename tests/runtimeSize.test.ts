/**
 * The size guard: the package's own runtime is declared at `motion:bundleKb`
 * (`motion-runtimes.ttl`), and the script it writes for a page that uses
 * every kind it plays stays under that, unminified.
 */
import { describe, expect, it } from 'vitest';
import { webAnimationsRuntime } from '../src/runtime';
import { motionRuntimeVocabulary } from '../src/runtimeVocabulary';
import type { RuntimeMotion } from '../src/runtimeContract';

const ours = motionRuntimeVocabulary().runtimes.find((r) => r.adapter.kind === 'generated-per-page')!;
const motionOf = (over: Partial<RuntimeMotion>): RuntimeMotion => ({
  id: 'm', timelineId: 't', target: { kind: 'dom', selector: '.a' }, start: { kind: 'load' },
  durationMs: 200, delayMs: 0, iterations: 1, direction: 'normal',
  frames: [{ offset: 0, values: { opacity: '0' } }, { offset: 1, values: { opacity: '1' }, easing: { variable: '--motion-feel-smooth', fallback: 'ease' } }],
  reduced: { plays: false, keeps: [] }, needs: [], ...over,
});

describe('the runtime stays its declared size', () => {
  it('is this package\'s one runtime written per page, covering what it declares', () => {
    expect(ours.iri).toBe('https://linked.cm/ont/motion/runtime/web-animations');
    expect(ours.bundleKb).toBeGreaterThan(0);
  });

  it('writes a page script for every kind it plays under its declared KB', () => {
    const adapter = webAnimationsRuntime({ runtime: ours.iri, covers: ours.capabilities, header: '/* generated */', cleanupPrefix: '__motion:' });
    const script = adapter.pageScript('page', [
      motionOf({ id: 'load' }),
      motionOf({ id: 'state', start: { kind: 'state', pseudoClass: ':hover' } }),
      motionOf({ id: 'view', start: { kind: 'in-view' } }),
      motionOf({ id: 'scroll', start: { kind: 'scroll', start: 'entry 0%', end: 'exit 100%', axis: 'inline' } }),
      motionOf({ id: 'loop', iterations: 'infinite', direction: 'alternate' }),
      motionOf({ id: 'follow', frames: [], follow: { lagMs: 120, easing: { css: 'linear' } } }),
    ]);
    /* The script's code, without the data the page brings. */
    const code = script.replace(/const motions = [\s\S]*?\];\n/, '');
    expect(code.length / 1024).toBeLessThanOrEqual(ours.bundleKb);
  });
});
