export type EnemyKind = 'cat' | 'bigdog' | 'bird' | 'gull';

export const LEVEL_COUNT = 100;
/** The first level where each harder enemy can appear. */
const BIRDS_FROM = 5;
const GULLS_FROM = 12;
const BIG_DOGS_FROM = 20;
/** From this level on, two enemies may arrive at the same time. */
const COMBOS_FROM = 15;
/** Above 1 keeps early and middle levels easier. Tuned by playing the levels with a bot. */
const EASING = 1.8;

export interface LevelParams {
  level: number;
  /** 0 on the first level, 1 on the last. Drives the enemies' own speed and the music. */
  difficulty: number;
  /** Seconds of flying until the dog crosses the finish line. */
  duration: number;
  /** World scroll speed in px/s. */
  speed: number;
  /** Seconds at the start with only sausages. */
  safeSeconds: number;
  /** Chance that a wave is an enemy rather than sausages. */
  enemyChance: number;
  /** Multiplier on the distance between waves; smaller means denser. */
  gapScale: number;
  /** Chance that an enemy wave brings a second, different enemy along. */
  comboChance: number;
  /** Enemy types that can appear; repeats make a type more common. */
  kinds: EnemyKind[];
  /** Seconds between hearts; a gap longer than the level means none. */
  heartGap: number;
  /** Where in the day/night cycle the level starts, in seconds. */
  timeOffset: number;
}

/**
 * Every level is computed from its number, so a level is always the same
 * kind of challenge. It grows from a quick, easy first level to a last
 * level that is close to impossible.
 */
export function levelParams(level: number): LevelParams {
  const n = Math.min(LEVEL_COUNT, Math.max(1, Math.round(level)));
  const t = (n - 1) / (LEVEL_COUNT - 1);
  // Eased, so the middle levels stay fair and the difficulty climbs steeply near the end.
  const hard = Math.pow(t, EASING);

  const kinds: EnemyKind[] = ['cat', 'cat'];
  if (n >= BIRDS_FROM) kinds.push('bird');
  if (n >= GULLS_FROM) kinds.push('gull');
  if (n >= BIG_DOGS_FROM) kinds.push('bigdog');
  // Later levels shift towards the dangerous enemies, one type at a time.
  if (n >= 35) kinds.push('bird');
  if (n >= 55) kinds.push('gull');
  if (n >= 75) kinds.push('bigdog');

  // The gap outgrows the level length near the end, so the last levels have no hearts.
  const heartGap = 18 + 70 * hard;
  return {
    level: n,
    difficulty: hard,
    duration: Math.round(35 + 25 * t),
    speed: 260 + 400 * hard,
    safeSeconds: 4,
    enemyChance: 0.35 + 0.6 * hard,
    gapScale: 1 - 0.55 * hard,
    comboChance: n < COMBOS_FROM ? 0 : 0.8 * hard,
    kinds,
    heartGap,
    timeOffset: ((n - 1) * 24) % 240,
  };
}
