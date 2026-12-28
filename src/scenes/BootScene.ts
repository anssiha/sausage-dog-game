import Phaser from 'phaser';
import { GROUND_Y, HEIGHT, WIDTH } from '../config';

/** Generates placeholder textures, then starts the game. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    const g = this.add.graphics();
    const make = (key: string, w: number, h: number, draw: () => void): void => {
      g.clear();
      draw();
      g.generateTexture(key, w, h);
    };

    make('sausage', 44, 20, () => {
      g.fillStyle(0xb5442f, 1).fillRoundedRect(2, 2, 40, 16, 8);
      g.fillStyle(0xd96a50, 1).fillRoundedRect(7, 4, 28, 4, 2);
      g.fillStyle(0x7a2a1c, 1).fillRect(0, 7, 3, 6).fillRect(41, 7, 3, 6);
    });

    make('bone', 28, 20, () => {
      g.fillStyle(0xf4f0e6, 1);
      g.fillRect(6, 7, 16, 6);
      g.fillCircle(6, 6, 4).fillCircle(6, 14, 4).fillCircle(22, 6, 4).fillCircle(22, 14, 4);
    });

    // Cat facing left; feet at the bottom edge.
    make('cat', 64, 52, () => {
      g.fillStyle(0x8a8a95, 1);
      g.fillEllipse(34, 34, 44, 28);
      g.fillCircle(16, 22, 13);
      g.fillTriangle(5, 14, 9, 0, 17, 11);
      g.fillTriangle(15, 10, 23, 0, 27, 14);
      g.lineStyle(6, 0x8a8a95, 1);
      g.beginPath().moveTo(54, 34).lineTo(62, 18).strokePath();
      g.fillStyle(0xf5e663, 1).fillCircle(12, 21, 3).fillCircle(21, 21, 3);
      g.fillStyle(0x111111, 1).fillRect(11, 19, 2, 4).fillRect(20, 19, 2, 4);
      g.fillStyle(0x6b6b75, 1).fillRect(18, 44, 6, 8).fillRect(44, 44, 6, 8);
    });

    // Big dog facing left.
    make('bigdog', 130, 100, () => {
      g.fillStyle(0x3d3d46, 1);
      g.fillRoundedRect(36, 34, 90, 48, 14);
      g.fillRoundedRect(4, 18, 52, 44, 14);
      g.fillStyle(0x2a2a31, 1).fillRoundedRect(44, 16, 16, 30, 6);
      g.fillStyle(0xb02a2a, 1).fillRect(46, 52, 12, 8);
      g.fillStyle(0xffffff, 1).fillCircle(14, 34, 5).fillRect(4, 48, 4, 6).fillRect(12, 48, 4, 6);
      g.fillStyle(0x111111, 1).fillCircle(12, 34, 2.5).fillCircle(4, 40, 4);
      g.fillStyle(0x2a2a31, 1).fillRect(44, 80, 14, 20).fillRect(104, 80, 14, 20);
    });

    // Pigeon facing left.
    make('bird', 44, 28, () => {
      g.fillStyle(0x9aa3ad, 1);
      g.fillEllipse(24, 16, 30, 18);
      g.fillCircle(10, 11, 7);
      g.fillStyle(0xe8b04a, 1).fillTriangle(4, 11, 0, 13, 5, 14);
      g.fillStyle(0x6c747d, 1).fillTriangle(20, 12, 36, 2, 34, 16);
      g.fillStyle(0x111111, 1).fillCircle(9, 9, 1.5);
    });

    make('cloud', WIDTH, 220, () => {
      g.fillStyle(0xffffff, 0.85);
      for (const [x, y, s] of [[120, 60, 1], [380, 120, 1.3], [640, 50, 0.9], [850, 140, 1.1]]) {
        g.fillEllipse(x, y, 110 * s, 34 * s).fillEllipse(x + 30 * s, y - 14 * s, 70 * s, 34 * s);
      }
    });

    make('houses', WIDTH, 200, () => {
      const colors = [0xc9a98a, 0xb7c4b0, 0xd2b48c, 0xa9b8c9];
      let x = 0;
      let i = 0;
      while (x < WIDTH) {
        const w = 90 + ((i * 37) % 60);
        const h = 70 + ((i * 53) % 70);
        g.fillStyle(colors[i % colors.length], 1).fillRect(x, 200 - h, w, h);
        g.fillStyle(0x8c5a44, 1).fillTriangle(x - 6, 200 - h, x + w / 2, 200 - h - 36, x + w + 6, 200 - h);
        g.fillStyle(0xfff4c2, 1).fillRect(x + 16, 200 - h + 18, 16, 18).fillRect(x + w - 34, 200 - h + 18, 16, 18);
        x += w + 8;
        i++;
      }
    });

    make('ground', 64, HEIGHT - GROUND_Y, () => {
      g.fillStyle(0x4caf50, 1).fillRect(0, 0, 64, 10);
      g.fillStyle(0x3d8c40, 1).fillRect(0, 10, 64, 4);
      g.fillStyle(0x6b4a2b, 1).fillRect(0, 14, 64, HEIGHT - GROUND_Y - 14);
    });

    g.destroy();
    this.scene.start('Game');
  }
}
