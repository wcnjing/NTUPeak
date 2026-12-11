import { describe, expect, it } from 'vitest';
import { progressOf, type StepId } from '../src/apply/steps.ts';

describe('journey', () => {
  it('groups steps into Phone, ID, Face, Done', () => {
    const want: [StepId, number][] = [
      ['welcome', 1], ['phone', 1], ['consent', 1],
      ['docType', 2], ['scanFront', 2], ['scanBack', 2], ['scanPage', 2], ['confirm', 2],
      ['selfie', 3], ['status', 4],
    ];
    for (const [step, n] of want) expect(progressOf(step)).toEqual({ n, of: 4 });
  });
});
