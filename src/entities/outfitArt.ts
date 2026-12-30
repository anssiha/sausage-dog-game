import Phaser from 'phaser';
import { Outfit } from '../outfit';

export const DEFAULT_PACK_COLOR = 0xc0392b;
const PACK_COLORS: Record<string, number> = {
  'pack-blue': 0x2f6fd6,
  'pack-yellow': 0xe8b923,
  'pack-pink': 0xe86aa6,
};

export function packColor(id?: string): number {
  return (id && PACK_COLORS[id]) || DEFAULT_PACK_COLOR;
}

/**
 * Draws the hat and the face items in the head's own coordinates: the head
 * circle is centred on (0, 0) with radius 14, the snout points right and the
 * eye is at about (7, -5).
 */
export function drawOutfit(g: Phaser.GameObjects.Graphics, outfit: Outfit): void {
  switch (outfit.hat) {
    case 'cap':
      g.fillStyle(0x2a62c9, 1).fillEllipse(0, -12, 28, 14);
      g.fillStyle(0x1d4a9e, 1).fillRoundedRect(4, -13, 21, 4, 2);
      break;
    case 'party':
      g.fillStyle(0xe84fa3, 1).fillTriangle(-9, -11, 9, -11, 1, -40);
      g.fillStyle(0xffe14d, 1).fillCircle(-2, -20, 2.5).fillCircle(3, -28, 2).fillCircle(2, -15, 2);
      g.fillStyle(0xffe14d, 1).fillCircle(1, -41, 4);
      break;
    case 'tophat':
      g.fillStyle(0x222222, 1).fillRoundedRect(-15, -17, 30, 5, 2).fillRect(-9, -37, 18, 21);
      g.fillStyle(0xc0192b, 1).fillRect(-9, -23, 18, 4);
      break;
    case 'crown':
      g.fillStyle(0xf2b01e, 1).fillRect(-9, -21, 18, 8);
      g.fillTriangle(-9, -21, -6, -32, -2, -21);
      g.fillTriangle(-4, -21, 0, -35, 4, -21);
      g.fillTriangle(2, -21, 6, -32, 9, -21);
      g.fillStyle(0xe63946, 1).fillCircle(0, -17, 2.2);
      break;
  }

  switch (outfit.face) {
    case 'sunglasses':
      g.lineStyle(2, 0x111111, 1).beginPath().moveTo(1, -5).lineTo(-11, -9).strokePath();
      g.fillStyle(0x111111, 1).fillEllipse(8, -5, 15, 11);
      g.fillStyle(0xffffff, 0.35).fillEllipse(5, -7, 5, 2.5);
      break;
    case 'specs':
      g.lineStyle(2, 0x222222, 1).beginPath().moveTo(1, -5).lineTo(-11, -9).strokePath();
      g.fillStyle(0xffffff, 0.3).fillCircle(8, -5, 7);
      g.lineStyle(2.5, 0x222222, 1).strokeCircle(8, -5, 7);
      break;
  }
}
