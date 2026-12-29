/**
 * The trigger detail: what starts a timeline when more than a `motion:trigger`
 * token says. Added without breaking a host written before it.
 */
import { describe, expect, it } from 'vitest';
import { declarationStore } from '../src/declarationCheck';
import { MOTION_ONTOLOGY_TTL } from '@linked.cm/motion-ont/turtle';
import { MOTION_RECORD_TTL } from '../src/turtle';
import * as v from '../src/vocabulary';
import { motionRecordLists, recordTokenDisagreements, triggerDetailTokens } from '../src/recordTokens';
import { MOTION_SHAPES, MOTION_TRIGGER_SHAPES } from '../src/recordShapes';

const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';

describe('the trigger detail', () => {
  it('declares its closed lists: how events combine, whose event, what starting does', () => {
    expect(triggerDetailTokens()).toEqual({
      combines: ['any', 'all', 'none', 'sequence'],
      listenTo: ['self', 'parent', 'page', 'node'],
      actions: ['play', 'reverse', 'toggle', 'restart', 'seek', 'pause'],
    });
  });

  it('adds the "on-event" trigger token, which a host written before it may leave undeclared', () => {
    const lists = motionRecordLists();
    expect(lists.triggers).toContain('on-event');
    const older = { ...lists, triggers: lists.triggers.filter((t) => t !== 'on-event') };
    expect(recordTokenDisagreements(older)).toEqual([]);
    expect(recordTokenDisagreements({ ...lists, triggers: [...lists.triggers, 'on-tuesday'] })).toEqual([
      'triggers: "on-tuesday" is not a token the motion record holds',
    ]);
  });

  it('lists exactly the terms the ontology declares for it, replacing only earlier Linked IRIs', () => {
    const store = declarationStore(MOTION_ONTOLOGY_TTL);
    for (const local of v.MOTION_TRIGGER_TERMS) {
      expect(store.getQuads(`${v.MOTION_NS}${local}`, RDF_TYPE, null, null).length, local).toBe(1);
    }
    for (const local of v.MOTION_TRIGGER_TERMS) expect(v.MOTION_RECORD_TERMS).not.toContain(local);
  });

  it('registers its shapes apart from the five record shapes, under the IRIs it names', () => {
    expect(MOTION_TRIGGER_SHAPES.map((s) => (s as unknown as { shape: { id: string } }).shape.id).sort()).toEqual(
      Object.values(v.MOTION_TRIGGER_SHAPE_IRIS).sort()
    );
    expect(MOTION_SHAPES).toHaveLength(5);
  });
});
