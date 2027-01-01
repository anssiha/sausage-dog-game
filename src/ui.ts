import Phaser from 'phaser';

/** A green rounded-looking text button, fixed to the screen. */
export function addPillButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  onTap: () => void,
): Phaser.GameObjects.Text {
  const button = scene.add
    .text(x, y, label, {
      fontSize: '24px',
      color: '#ffffff',
      fontStyle: 'bold',
      backgroundColor: '#3d8c40',
      padding: { x: 16, y: 8 },
    })
    .setOrigin(0.5)
    .setDepth(210)
    .setScrollFactor(0)
    .setInteractive({ useHandCursor: true });
  // On release rather than on press: browsers only allow sharing and
  // clipboard access in response to a completed tap. The press must have
  // begun on the button too, so a finger that was already down (say, still
  // steering the dog) cannot trigger it by lifting.
  let pressed = false;
  button.on('pointerdown', () => (pressed = true));
  button.on('pointerout', () => (pressed = false));
  button.on('pointerup', () => {
    if (!pressed) return;
    pressed = false;
    onTap();
  });
  return button;
}

/** A short message that fades away by itself. */
export function showNote(scene: Phaser.Scene, x: number, y: number, message: string): void {
  const note = scene.add
    .text(x, y, message, { fontSize: '22px', color: '#2b1a0a', fontStyle: 'bold', stroke: '#ffffff', strokeThickness: 4 })
    .setOrigin(0.5)
    .setDepth(210)
    .setScrollFactor(0);
  scene.tweens.add({ targets: note, alpha: 0, delay: 1800, duration: 600, onComplete: () => note.destroy() });
}

export function isTouchDevice(): boolean {
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

export function controlLabel(mode: 'stick' | 'direct'): string {
  return mode === 'stick' ? 'Ohjaus: ohjain' : 'Ohjaus: suora veto';
}
