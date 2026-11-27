import { describe, expect, it } from 'vitest';
import { fillFraction } from './timeline';

describe('fillFraction', () => {
  it.each([
    [100, 200, 50, 0],
    [100, 200, 200, 0.5],
    [100, 200, 400, 1],
  ])('top %s, height %s, line %s is %s', (top, height, line, expected) => {
    expect(fillFraction(top, height, line)).toBe(expected);
  });

  it('treats an empty box as filled once the line passes it', () => {
    expect(fillFraction(100, 0, 50)).toBe(0);
    expect(fillFraction(100, 0, 100)).toBe(1);
  });
});
