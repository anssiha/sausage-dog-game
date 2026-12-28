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
