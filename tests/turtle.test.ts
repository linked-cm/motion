/** `src/turtle.ts` is generated from `ontologies/*.ttl`; the Turtle is the source of truth. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderTurtleModule } from '../scripts/generate-turtle.mjs';

describe('the Turtle constants', () => {
  it('are what scripts/generate-turtle.mjs writes from ontologies/', () => {
    expect(readFileSync(join(__dirname, '..', 'src', 'turtle.ts'), 'utf8')).toBe(renderTurtleModule());
  });
});
