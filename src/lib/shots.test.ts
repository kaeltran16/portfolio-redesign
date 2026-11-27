import { describe, expect, it } from 'vitest';
import { placeShots } from './shots';

const sections = [
  { heading: 'One', body: ['a', 'b'] },
  { heading: 'Two', body: ['c'] },
];

describe('placeShots', () => {
  it('gives each paragraph a cell: the owning shot, a shot it also brings forward, or nothing', () => {
    const grid = placeShots(sections, [
      { at: { heading: 'One', paragraph: 1 } },
      { at: { heading: 'Two', paragraph: 0 }, alsoAt: [{ heading: 'One', paragraph: 0 }] },
    ]);
    expect(grid).toEqual([
      [{ shot: 1, owns: false }, { shot: 0, owns: true }],
      [{ shot: 1, owns: true }],
    ]);
  });

  it('leaves every cell empty without shots', () => {
    expect(placeShots(sections, [])).toEqual([[undefined, undefined], [undefined]]);
  });

  it.each([
    ['a missing heading', [{ at: { heading: 'Three', paragraph: 0 } }], /Three.*0/],
    ['a paragraph past the end', [{ at: { heading: 'Two', paragraph: 1 } }], /Two.*1/],
    ['a negative paragraph', [{ at: { heading: 'One', paragraph: -1 } }], /One.*-1/],
    ['a fractional paragraph', [{ at: { heading: 'One', paragraph: 0.5 } }], /One.*0\.5/],
    ['an alsoAt past the end', [{ at: { heading: 'One', paragraph: 0 }, alsoAt: [{ heading: 'One', paragraph: 2 }] }], /One.*2/],
    ['two shots at one paragraph', [{ at: { heading: 'One', paragraph: 0 } }, { at: { heading: 'One', paragraph: 0 } }], /One.*0/],
    ['an alsoAt on an owned paragraph', [{ at: { heading: 'Two', paragraph: 0 } }, { at: { heading: 'One', paragraph: 0 }, alsoAt: [{ heading: 'Two', paragraph: 0 }] }], /Two.*0/],
    ['a shot claiming its own paragraph again', [{ at: { heading: 'One', paragraph: 0 }, alsoAt: [{ heading: 'One', paragraph: 0 }] }], /One.*0/],
  ])('throws on %s, naming the heading and paragraph', (_, shots, message) => {
    expect(() => placeShots(sections, shots)).toThrow(message);
  });
});
