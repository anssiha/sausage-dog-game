/** Minimum game width and the fixed game height, in game pixels. */
export const WIDTH = 960;
export const HEIGHT = 540;
/** Widest game area used on very wide screens. */
export const MAX_WIDTH = 1400;

/**
 * Game width that fills a window of the given size: the height stays fixed
 * and wide screens get extra width instead of black bars.
 */
export function gameWidthFor(windowWidth: number, windowHeight: number): number {
  const wanted = Math.round((HEIGHT * windowWidth) / Math.max(1, windowHeight));
  return Math.min(MAX_WIDTH, Math.max(WIDTH, wanted));
}
/** Y of the ground surface. */
export const GROUND_Y = 496;
