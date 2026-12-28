import Phaser from 'phaser';
import { GROUND_Y, HEIGHT } from '../config';

/** One full day-night cycle, in seconds of play. */
const CYCLE_SECONDS = 240;

interface Keyframe {
  /** Position in the cycle, 0..1. */
  at: number;
  sky: number;
  /** Multiplied onto the houses, clouds and ground. */
  tint: number;
  /** 0 by day, 1 in the middle of the night. */
  night: number;
}

const KEYFRAMES: Keyframe[] = [
  { at: 0.0, sky: 0x8fd3f4, tint: 0xffffff, night: 0 },
  { at: 0.3, sky: 0x8fd3f4, tint: 0xffffff, night: 0 },
  { at: 0.42, sky: 0xf29e6b, tint: 0xffcfa0, night: 0.15 },
  { at: 0.55, sky: 0x1b2347, tint: 0x6a70a8, night: 1 },
  { at: 0.8, sky: 0x1b2347, tint: 0x6a70a8, night: 1 },
  { at: 0.92, sky: 0xf2b8a0, tint: 0xe6c8c8, night: 0.2 },
  { at: 1.0, sky: 0x8fd3f4, tint: 0xffffff, night: 0 },
];

function lerpColor(a: number, b: number, t: number): number {
  const channel = (shift: number): number => {
    const ca = (a >> shift) & 0xff;
    const cb = (b >> shift) & 0xff;
    return Math.round(ca + (cb - ca) * t);
  };
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

/**
 * The scrolling town in the background, shared by the menu and the game.
 * It also changes from day to sunset to night as time goes by.
 */
export class Scenery {
  private readonly stars: Phaser.GameObjects.TileSprite;
  private readonly moon: Phaser.GameObjects.Image;
  private readonly clouds: Phaser.GameObjects.TileSprite;
  private readonly houses: Phaser.GameObjects.TileSprite;
  private readonly ground: Phaser.GameObjects.TileSprite;

  constructor(private readonly scene: Phaser.Scene) {
    const w = scene.scale.width;
    this.stars = scene.add.tileSprite(0, 0, w, 300, 'stars').setOrigin(0).setDepth(-2).setAlpha(0);
    this.moon = scene.add.image(w - 150, 90, 'moon').setDepth(-1).setAlpha(0);
    this.clouds = scene.add.tileSprite(0, 0, w, 220, 'cloud').setOrigin(0).setDepth(0);
    this.houses = scene.add.tileSprite(0, GROUND_Y - 200, w, 200, 'houses').setOrigin(0).setDepth(1);
    this.ground = scene.add.tileSprite(0, GROUND_Y, w, HEIGHT - GROUND_Y, 'ground').setOrigin(0).setDepth(5);
    this.setTime(0);
  }

  /** Scrolls the layers; the nearer the layer, the faster it moves. */
  scroll(dt: number, speed: number): void {
    this.stars.tilePositionX += speed * 0.02 * dt;
    this.clouds.tilePositionX += speed * 0.12 * dt;
    this.houses.tilePositionX += speed * 0.35 * dt;
    this.ground.tilePositionX += speed * dt;
  }

  /** Sets the time of day from the seconds played. */
  setTime(elapsedSeconds: number): void {
    const position = (elapsedSeconds % CYCLE_SECONDS) / CYCLE_SECONDS;
    let i = 0;
    while (i < KEYFRAMES.length - 2 && position > KEYFRAMES[i + 1].at) i++;
    const from = KEYFRAMES[i];
    const to = KEYFRAMES[i + 1];
    const t = Phaser.Math.Clamp((position - from.at) / (to.at - from.at), 0, 1);

    this.scene.cameras.main.setBackgroundColor(lerpColor(from.sky, to.sky, t));
    const tint = lerpColor(from.tint, to.tint, t);
    this.clouds.setTint(tint);
    this.houses.setTint(tint);
    this.ground.setTint(tint);
    const night = Phaser.Math.Linear(from.night, to.night, t);
    this.stars.setAlpha(night);
    this.moon.setAlpha(night);
  }

  /** Call when the game width changes. */
  resize(): void {
    const w = this.scene.scale.width;
    this.stars.setSize(w, 300);
    this.clouds.setSize(w, 220);
    this.houses.setSize(w, 200);
    this.ground.setSize(w, HEIGHT - GROUND_Y);
    this.moon.setX(w - 150);
  }
}
