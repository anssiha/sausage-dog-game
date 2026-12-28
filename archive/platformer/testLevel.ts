export const TILE = 32;
export const COLS = 90;
export const ROWS = 24;
/** Row of the walkable surface. */
export const GROUND_ROW = 22;

export interface LevelData {
  /** Row-major grid. '#' = solid, '.' = empty. */
  grid: string[][];
  /** Dog spawn position in pixels. */
  spawn: { x: number; y: number };
  /** Goal (bone) centre position in pixels. */
  goal: { x: number; y: number };
}

/**
 * Test level for the stretch mechanic. Gap widths (tiles): 3 can be jumped.
 * 10 and 12 are too wide to jump and the head never stretches over thin air,
 * so the dog has to stand up and tip over to bridge them, then pull itself
 * across like an inchworm. At the end two tall steps (6 and 4
 * tiles) can only be climbed by standing up and tipping over onto them.
 */
export function buildTestLevel(): LevelData {
  const grid: string[][] = Array.from({ length: ROWS }, () => Array<string>(COLS).fill('.'));

  const fill = (c0: number, c1: number, r0: number, r1: number): void => {
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) grid[r][c] = '#';
  };

  const ground = (c0: number, c1: number): void => fill(c0, c1, GROUND_ROW, ROWS - 1);
  ground(0, 16); // start
  ground(20, 30); // after the 3-tile gap
  ground(41, 52); // after the 10-tile gap
  ground(65, COLS - 1); // after the 12-tile gap

  // Two tall steps. The first shelf is 8 tiles wide, the second 5 tiles, so
  // the dog has to be long enough to reach up but short enough to fit.
  fill(76, 83, GROUND_ROW - 6, GROUND_ROW - 1);
  fill(84, COLS - 2, GROUND_ROW - 10, GROUND_ROW - 1);

  // Walls at both ends.
  fill(0, 0, 0, ROWS - 1);
  fill(COLS - 1, COLS - 1, 0, ROWS - 1);

  return {
    grid,
    spawn: { x: 3 * TILE, y: (GROUND_ROW - 1) * TILE },
    goal: { x: 86 * TILE + TILE / 2, y: (GROUND_ROW - 10) * TILE - 14 },
  };
}
