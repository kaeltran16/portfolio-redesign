// where each case shot sits in the case text; no dom, so it is unit tested
import type { ShotPlace } from '../data';

export type ShotCell = { shot: number; owns: boolean } | undefined;

// one cell per paragraph, aligned with sections[i].body[j]. a shot owns its `at` paragraph (shown inline there) and
// is only brought forward from its `alsoAt` ones. throws at build so a bad placement never ships
export function placeShots(
  sections: { heading: string; body: string[] }[],
  shots: { at: ShotPlace; alsoAt?: ShotPlace[] }[],
): ShotCell[][] {
  const grid: ShotCell[][] = sections.map(s => s.body.map(() => undefined));
  const claim = ({ heading, paragraph }: ShotPlace, cell: NonNullable<ShotCell>) => {
    const where = `"${heading}" paragraph ${paragraph}`;
    const index = sections.findIndex(s => s.heading === heading);
    if (index === -1) throw new Error(`shot ${cell.shot} is placed at ${where}, but there is no such heading`);
    const row = grid[index];
    if (!Number.isInteger(paragraph) || paragraph < 0 || paragraph >= row.length) {
      throw new Error(`shot ${cell.shot} is placed at ${where}, but that section has ${row.length} paragraphs`);
    }
    const taken = row[paragraph];
    if (taken) throw new Error(`shots ${taken.shot} and ${cell.shot} both claim ${where}`);
    row[paragraph] = cell;
  };
  shots.forEach(({ at, alsoAt = [] }, shot) => {
    claim(at, { shot, owns: true });
    for (const place of alsoAt) claim(place, { shot, owns: false });
  });
  return grid;
}
