import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { LevelSelectScene } from './scenes/LevelSelectScene';
import { MenuScene } from './scenes/MenuScene';
import { ShopScene } from './scenes/ShopScene';
import { gameWidthFor, HEIGHT } from './config';
import { setUpUpdates } from './pwa';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#87ceeb',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: gameWidthFor(window.innerWidth, window.innerHeight),
    height: HEIGHT,
  },
  physics: {
    default: 'arcade',
    arcade: { gravity: { x: 0, y: 0 }, debug: false },
  },
  scene: [BootScene, MenuScene, LevelSelectScene, ShopScene, GameScene],
});

// Handy for debugging in the browser console; not included in production builds.
if (import.meta.env.DEV) (window as unknown as { __game: Phaser.Game }).__game = game;

// Keep the game area matched to the window (rotation, fullscreen, resizing).
const fitToWindow = (): void => {
  const width = gameWidthFor(window.innerWidth, window.innerHeight);
  if (width !== game.scale.gameSize.width) game.scale.setGameSize(width, HEIGHT);
};
window.addEventListener('resize', fitToWindow);
window.addEventListener('orientationchange', () => setTimeout(fitToWindow, 200));

setUpUpdates();
