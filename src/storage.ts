import { findItem, ITEMS, Outfit, Slot } from './outfit';

const HIGH_SCORE_KEY = 'makkarakoira-high-score';

export function loadHighScore(): number {
  try {
    return Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function saveHighScore(value: number): void {
  try {
    localStorage.setItem(HIGH_SCORE_KEY, String(value));
  } catch {
    // Storage can be unavailable (private mode); the score is just not kept.
  }
}

/** How touch steers the dog: a floating joystick, or flying straight to the finger. */
export type ControlMode = 'stick' | 'direct';
const CONTROL_KEY = 'makkarakoira-control';

export function loadControlMode(): ControlMode {
  try {
    return localStorage.getItem(CONTROL_KEY) === 'direct' ? 'direct' : 'stick';
  } catch {
    return 'stick';
  }
}

export function saveControlMode(mode: ControlMode): void {
  try {
    localStorage.setItem(CONTROL_KEY, mode);
  } catch {
    // Not being able to remember the choice is fine.
  }
}

/** Best star rating (0 = not cleared) for each level, in order. */
const LEVELS_KEY = 'makkarakoira-levels';

export function loadLevelStars(count: number): number[] {
  const stars = new Array<number>(count).fill(0);
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(LEVELS_KEY) ?? '[]');
    if (Array.isArray(saved)) {
      for (let i = 0; i < count; i++) stars[i] = Math.min(3, Math.max(0, Math.floor(Number(saved[i]) || 0)));
    }
  } catch {
    // Unreadable or unavailable storage counts as no progress.
  }
  return stars;
}

/** Remembers the rating if it beats the previous best. */
export function saveLevelStars(level: number, count: number, rating: number): void {
  const stars = loadLevelStars(count);
  stars[level - 1] = Math.max(stars[level - 1], rating);
  try {
    localStorage.setItem(LEVELS_KEY, JSON.stringify(stars));
  } catch {
    // The progress is just not kept.
  }
}

/** The highest level that can be played: one past the furthest cleared level. */
export function highestUnlocked(stars: number[]): number {
  let cleared = 0;
  stars.forEach((s, i) => {
    if (s > 0) cleared = i + 1;
  });
  return Math.min(stars.length, cleared + 1);
}

/** Coins, the things bought with them and what the dog wears. */
export interface ShopState {
  coins: number;
  owned: string[];
  outfit: Outfit;
}

const SHOP_KEY = 'makkarakoira-shop';

export function loadShop(): ShopState {
  const state: ShopState = { coins: 0, owned: [], outfit: {} };
  try {
    const saved = JSON.parse(localStorage.getItem(SHOP_KEY) ?? '{}') as Partial<ShopState>;
    state.coins = Math.max(0, Math.floor(Number(saved.coins) || 0));
    if (Array.isArray(saved.owned)) state.owned = saved.owned.filter((id) => ITEMS.some((item) => item.id === id));
    for (const slot of ['hat', 'face', 'pack'] as Slot[]) {
      const id = saved.outfit?.[slot];
      const item = findItem(id);
      if (item && item.slot === slot && state.owned.includes(item.id)) state.outfit[slot] = item.id;
    }
  } catch {
    // Unreadable or unavailable storage counts as an empty shop.
  }
  return state;
}

export function saveShop(state: ShopState): void {
  try {
    localStorage.setItem(SHOP_KEY, JSON.stringify(state));
  } catch {
    // The coins and purchases are just not kept.
  }
}

/** Adds coins and returns the new total. */
export function addCoins(count: number): number {
  const state = loadShop();
  state.coins += count;
  saveShop(state);
  return state.coins;
}
