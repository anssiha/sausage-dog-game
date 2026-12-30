import Phaser from 'phaser';
import { GROUND_Y } from '../config';
import { Outfit } from '../outfit';
import { loadShop } from '../storage';
import { DEFAULT_PACK_COLOR, drawOutfit, packColor } from './outfitArt';

const SEGMENT_SPACING = 15;
const START_SEGMENTS = 6;
const MIN_SEGMENTS = 4;
const MAX_SEGMENTS = 26;
const MAX_SPEED = 340;
/** How quickly the velocity follows the wanted velocity (1/s). */
const RESPONSE = 9;
const DROOP = 70;

const BODY_COLOR = 0x7b4a24;
const BODY_ALT_COLOR = 0x8a5529;
const BELLY_COLOR = 0xa86f3a;
const EAR_COLOR = 0x4e2e14;

export interface FlyInput {
  /** Direction axes. Keyboard gives -1, 0 or 1; a joystick gives values in between. */
  x: number;
  y: number;
  /** If set, the dog flies towards this point (touch or mouse). */
  target?: { x: number; y: number };
}

export interface Circle {
  x: number;
  y: number;
  r: number;
}

interface Point {
  x: number;
  y: number;
}

/**
 * A dachshund with a rotor backpack. The body is a chain of segments that
 * trails behind the head, so the dog gets longer by adding segments.
 */
export class FlyingDog {
  /** Rightmost x the head may reach. Set by the scene to match the screen width. */
  maxX = 760;

  private segments: Point[] = [];
  private vx = 0;
  private vy = 0;
  private rotorPhase = 0;
  private earPhase = 0;
  private invulnerableFor = 0;
  private clock = 0;
  private packColor = DEFAULT_PACK_COLOR;

  private readonly body: Phaser.GameObjects.Graphics;
  private readonly rotor: Phaser.GameObjects.Graphics;
  private readonly head: Phaser.GameObjects.Graphics;
  private readonly ear: Phaser.GameObjects.Graphics;
  private readonly outfitGfx: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.body = scene.add.graphics().setDepth(10);
    this.rotor = scene.add.graphics().setDepth(12);
    this.head = scene.add.graphics().setDepth(11);
    this.ear = scene.add.graphics().setDepth(12);
    this.outfitGfx = scene.add.graphics().setDepth(13);
    this.drawHead();
    this.drawEar();
    this.setOutfit(loadShop().outfit);
    this.reset(x, y);
  }

  /** Changes the hat, glasses and backpack colour. */
  setOutfit(outfit: Outfit): void {
    this.packColor = packColor(outfit.pack);
    this.outfitGfx.clear();
    drawOutfit(this.outfitGfx, outfit);
  }

  reset(x: number, y: number): void {
    this.segments = [];
    for (let i = 0; i < START_SEGMENTS; i++) {
      this.segments.push({ x: x - i * SEGMENT_SPACING, y });
    }
    this.vx = 0;
    this.vy = 0;
    this.invulnerableFor = 0;
  }

  get headPos(): Point {
    return this.segments[0];
  }

  /** 0..1: how fast the dog is currently moving. */
  get motion(): number {
    return Math.min(1, Math.hypot(this.vx, this.vy) / MAX_SPEED);
  }

  get segmentCount(): number {
    return this.segments.length;
  }

  /** Body length in px, from nose to tail tip. */
  get length(): number {
    return (this.segments.length - 1) * SEGMENT_SPACING + 36;
  }

  get invulnerable(): boolean {
    return this.invulnerableFor > 0;
  }

  grow(count = 1): void {
    for (let i = 0; i < count && this.segments.length < MAX_SEGMENTS; i++) {
      const tail = this.segments[this.segments.length - 1];
      this.segments.push({ x: tail.x - SEGMENT_SPACING, y: tail.y });
    }
  }

  /** Loses segments and becomes briefly invulnerable. Returns the new count. */
  hurt(lose: number, invulnerableSeconds: number): number {
    this.segments.length = Math.max(MIN_SEGMENTS, this.segments.length - lose);
    this.invulnerableFor = invulnerableSeconds;
    this.vx = -120;
    return this.segments.length;
  }

  /** Circles used for collisions, a little smaller than the drawing. */
  hitCircles(): Circle[] {
    return this.segments.map((s, i) => ({ x: s.x, y: s.y, r: i === 0 ? 11 : 9 }));
  }

  update(dt: number, input: FlyInput): void {
    this.clock += dt;
    this.invulnerableFor = Math.max(0, this.invulnerableFor - dt);

    const head = this.segments[0];
    let wantX: number;
    let wantY: number;
    if (input.target) {
      wantX = Phaser.Math.Clamp((input.target.x - head.x) * 5, -MAX_SPEED, MAX_SPEED);
      wantY = Phaser.Math.Clamp((input.target.y - head.y) * 5, -MAX_SPEED, MAX_SPEED);
    } else {
      // Only shrink vectors longer than 1, so a half-pushed stick is slower.
      const len = Math.max(1, Math.hypot(input.x, input.y));
      wantX = (input.x / len) * MAX_SPEED;
      wantY = (input.y / len) * MAX_SPEED;
    }
    const ease = Math.min(1, RESPONSE * dt);
    this.vx += (wantX - this.vx) * ease;
    this.vy += (wantY - this.vy) * ease;

    head.x += this.vx * dt;
    head.y += this.vy * dt;
    head.x = Phaser.Math.Clamp(head.x, 40, this.maxX);
    head.y = Phaser.Math.Clamp(head.y, 40, GROUND_Y - 24);

    // Each segment sags a little, then is pulled back to its spacing.
    for (let i = 1; i < this.segments.length; i++) {
      const prev = this.segments[i - 1];
      const seg = this.segments[i];
      seg.y += DROOP * dt * (0.4 + i * 0.05);
      const dx = prev.x - seg.x;
      const dy = prev.y - seg.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      if (dist > SEGMENT_SPACING) {
        seg.x = prev.x - (dx / dist) * SEGMENT_SPACING;
        seg.y = prev.y - (dy / dist) * SEGMENT_SPACING;
      }
      seg.y = Math.min(seg.y, GROUND_Y - 10);
    }

    this.rotorPhase += dt * 38;
    this.earPhase += dt * (6 + Math.hypot(this.vx, this.vy) * 0.03);
    this.draw();
  }

  private draw(): void {
    const blink = this.invulnerable && Math.floor(this.clock * 14) % 2 === 0;
    const alpha = blink ? 0.3 : 1;
    for (const g of [this.body, this.rotor, this.head, this.ear, this.outfitGfx]) g.setAlpha(alpha);

    const segs = this.segments;
    const n = segs.length;
    const b = this.body;
    b.clear();

    // Legs dangle from the shoulders and hips.
    const sway = Math.sin(this.clock * 9) * 3;
    b.lineStyle(5, EAR_COLOR, 1);
    for (const i of [1, 2, n - 3, n - 2]) {
      if (i < 1 || i >= n) continue;
      const s = segs[i];
      b.beginPath();
      b.moveTo(s.x, s.y + 6);
      b.lineTo(s.x + sway * (i % 2 ? 1 : -1), s.y + 20);
      b.strokePath();
    }

    // Tail: a short wagging line behind the last segment.
    const last = segs[n - 1];
    const before = segs[n - 2];
    const tdx = last.x - before.x;
    const tdy = last.y - before.y;
    const tlen = Math.hypot(tdx, tdy) || 1;
    b.lineStyle(4, BODY_COLOR, 1);
    b.beginPath();
    b.moveTo(last.x, last.y);
    b.lineTo(
      last.x + (tdx / tlen) * 12,
      last.y + (tdy / tlen) * 12 - 6 + Math.sin(this.clock * 14) * 4,
    );
    b.strokePath();

    // Body segments from tail to the neck.
    for (let i = n - 1; i >= 1; i--) {
      const s = segs[i];
      const taper = i > n - 3 ? 0.75 : 1;
      b.fillStyle(i % 2 ? BODY_COLOR : BODY_ALT_COLOR, 1);
      b.fillCircle(s.x, s.y, 12 * taper);
      b.fillStyle(BELLY_COLOR, 1);
      b.fillCircle(s.x, s.y + 6 * taper, 5 * taper);
    }

    // Backpack and rotor on the shoulders.
    const pack = segs[Math.min(2, n - 1)];
    const r = this.rotor;
    r.clear();
    r.fillStyle(this.packColor, 1);
    r.fillRoundedRect(pack.x - 8, pack.y - 20, 16, 14, 3);
    r.lineStyle(3, 0x333333, 1);
    r.beginPath();
    r.moveTo(pack.x, pack.y - 20);
    r.lineTo(pack.x, pack.y - 30);
    r.strokePath();
    const span = 78 * (0.55 + 0.45 * Math.abs(Math.cos(this.rotorPhase)));
    r.fillStyle(0xdddddd, 0.25);
    r.fillEllipse(pack.x, pack.y - 31, 86, 7);
    r.fillStyle(0x444444, 0.9);
    r.fillEllipse(pack.x, pack.y - 31, span, 4);

    // Head faces forward, nose tilting with vertical speed.
    const head = segs[0];
    const tilt = Phaser.Math.Clamp(this.vy / MAX_SPEED, -1, 1) * 0.45;
    this.head.setPosition(head.x, head.y).setRotation(tilt);
    this.outfitGfx.setPosition(head.x, head.y).setRotation(tilt);
    this.ear.setPosition(head.x - 3, head.y - 7).setRotation(tilt + 0.35 + Math.sin(this.earPhase) * 0.45);
  }

  private drawHead(): void {
    const g = this.head;
    g.fillStyle(BODY_COLOR, 1);
    g.fillCircle(0, 0, 14);
    g.fillRoundedRect(4, -6, 24, 13, 5);
    g.fillStyle(0x111111, 1);
    g.fillCircle(27, -2, 3); // nose
    g.fillStyle(0xffffff, 1);
    g.fillCircle(6, -5, 3.5);
    g.fillStyle(0x111111, 1);
    g.fillCircle(7.5, -5, 1.8); // eye
  }

  private drawEar(): void {
    const g = this.ear;
    g.fillStyle(EAR_COLOR, 1);
    g.fillRoundedRect(-5, 0, 11, 24, 5);
  }
}
