/**
 * Earlier Linked IRIs (`dcterms:replaces`): a record saved with
 * `https://vocab.linked.cm/motion#` or `https://id.linked.cm/motion/`,
 * and a draft's operations naming them, migrate with nothing lost.
 */
import { describe, expect, it } from 'vitest';
import { DataFactory, Parser, Writer } from 'n3';
import type { Quad } from 'n3';
import {
  currentMotionIri,
  formerMotionIri,
  formerMotionJson,
  migrateMotionJson,
  migrateMotionQuads,
  migrateMotionText,
  motionIriRewrites,
  MotionMigrationError,
} from '../src/migration';
import * as v from '../src/vocabulary';

const OLD = v.FORMER_LINKED_MOTION_NS;
const OLD_INST = v.FORMER_LINKED_MOTION_INSTANCES;
const savedBefore = {
  version: 1,
  roots: ['tl-1'],
  nodes: {
    'tl-1': {
      id: 'tl-1',
      type: `${OLD}MotionTimeline`,
      values: {
        [`${OLD}scope`]: 'node:hero',
        [`${OLD}axis`]: 'time',
        [`${OLD}trigger`]: 'on-hover',
        [`${OLD}durationMs`]: 160,
        [`${OLD}use`]: 'https://example.org/use/into-hover',
        [`${OLD}loop`]: `${OLD_INST}loop/back-and-forth`,
        [`${OLD}reduced`]: `${OLD_INST}reduced/suppress`,
        [`${OLD}reducedSignature`]: 'signed:ada',
      },
      children: ['tr-1'],
    },
    'tr-1': {
      id: 'tr-1',
      type: `${OLD}MotionTrack`,
      values: { [`${OLD}targetNodeId`]: 'node:hero', [`${OLD}propertyShape`]: 'https://example.org/track/opacity' },
      children: ['k-1', 'k-2', 's-1'],
    },
    'k-1': { id: 'k-1', type: `${OLD}MotionKeyframe`, values: { [`${OLD}position`]: 0, [`${OLD}value`]: '0', [`${OLD}provenance`]: 'human' }, children: [] },
    'k-2': { id: 'k-2', type: `${OLD}MotionKeyframe`, values: { [`${OLD}position`]: 1, [`${OLD}value`]: '1', [`${OLD}provenance`]: 'ai' }, children: [] },
    's-1': {
      id: 's-1',
      type: `${OLD}MotionSegment`,
      values: { [`${OLD}fromKeyframe`]: 'k-1', [`${OLD}toKeyframe`]: 'k-2', [`${OLD}interpolation`]: 'spring', [`${OLD}springStiffness`]: 220, [`${OLD}springDamping`]: 18, [`${OLD}feel`]: 'https://example.org/feel/springy' },
      children: [],
    },
  },
};

const leaves = (value: unknown, at = '$', out: string[] = []): string[] => {
  if (value && typeof value === 'object') for (const [k, item] of Object.entries(value)) leaves(item, `${at}.${currentMotionIri(k)}`, out);
  else out.push(`${at}=${typeof value === 'string' ? currentMotionIri(value) : JSON.stringify(value)}`);
  return out;
};

describe('a saved record using earlier Linked IRIs', () => {
  const { value: migrated, rewrites } = migrateMotionJson(savedBefore);

  it('names only current IRIs after migrating, and every node, value and child is kept', () => {
    expect(rewrites).toBeGreaterThan(0);
    const text = JSON.stringify(migrated);
    expect(text).not.toContain(OLD);
    expect(text).not.toContain(`${OLD_INST}loop/`);
    expect(text).toContain(v.MOTION_LOOPS.backAndForth);
    expect(text).toContain(v.MOTION_REDUCED.suppress);
    expect(leaves(migrated).sort()).toEqual(leaves(savedBefore).sort());
  });

  it('round-trips back to the exact saved JSON', () => {
    const reread = JSON.parse(JSON.stringify(migrated, null, 2));
    expect(JSON.stringify(formerMotionJson(reread))).toBe(JSON.stringify(savedBefore));
  });

  it('is idempotent on current IRIs', () => {
    const again = migrateMotionJson(migrated);
    expect(again.rewrites).toBe(0);
    expect(again.value).toBe(migrated);
  });

  it('migrates draft operations and refuses conflicting keys', () => {
    const op = { op: 'set-addon-value', target: 'tl-1', path: `${OLD}loop`, before: `${OLD_INST}loop/loop`, after: `${OLD_INST}loop/once` };
    expect(migrateMotionJson(op).value).toEqual({ ...op, path: v.loop.id, before: v.MOTION_LOOPS.loop, after: v.MOTION_LOOPS.once });
    expect(() => migrateMotionJson({ values: { [`${OLD}axis`]: 'time', [v.axis.id]: 'scroll' } })).toThrow(MotionMigrationError);
    expect(migrateMotionJson({ a: 'https://example.org/other/thing', b: `${OLD}` }).rewrites).toBe(0);
  });

  it('migrates quads and JSON literals losslessly', () => {
    const stored = `
<https://example.org/record/1> <${OLD}axis> "time" .
<https://example.org/draft/1> <https://example.org/draftJson> "{\\"type\\":\\"${OLD}MotionTimeline\\",\\"values\\":{\\"${OLD}loop\\":\\"${OLD_INST}loop/loop\\"}}" .
`;
    const quads = new Parser().parse(stored) as Quad[];
    const { namedNode, literal, quad } = DataFactory;
    const rebuild = (q: Quad, t: { subject: string; predicate: string; object: string; graph: string; objectIsLiteral: boolean }) =>
      quad(
        q.subject.termType === 'NamedNode' ? namedNode(t.subject) : q.subject,
        namedNode(t.predicate),
        t.objectIsLiteral ? literal(t.object, (q.object as { language?: string }).language || (q.object as { datatype?: never }).datatype) : q.object.termType === 'NamedNode' ? namedNode(t.object) : q.object,
        q.graph,
      ) as Quad;
    const { quads: moved, rewritten } = migrateMotionQuads(quads, rebuild);
    expect(rewritten).toBe(2);
    const out = new Writer({ format: 'N-Quads' }).quadsToString([...moved]);
    expect(out).toContain(`<${v.axis.id}>`);
    expect(out).toContain(v.MOTION_LOOPS.loop);
    expect(motionIriRewrites().find((r) => r.from === `${OLD}axis`)?.to).toBe(v.axis.id);
    expect(formerMotionIri(v.axis.id)).toBe(`${OLD}axis`);
    expect(migrateMotionText(`${OLD}axis`)).toBe(v.axis.id);
  });
});
