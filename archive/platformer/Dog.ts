import Phaser from 'phaser';

export interface DogInput {
  left: boolean;
  right: boolean;
  jumpHeld: boolean;
  jumpPressed: boolean;
  /** Stretch the head forward (or up); the rear stays put. */
  extend: boolean;
  /** Shorten the body. */
  retract: boolean;
  /** Stand up, or lie back down. */
  standPressed: boolean;
  /** While upright: tip over to the left or right. */
  leftPressed: boolean;
  rightPressed: boolean;
}

const RUN_SPEED = 220;
const ACCEL = 1400;
const DRAG = 1800;
const JUMP_SPEED = -420;
/** Share of the jump speed kept at maximum length. */
const LONG_JUMP_FACTOR = 0.25;
const JUMP_CUT = 0.45;
const COYOTE_MS = 90;
const JUMP_BUFFER_MS = 110;
/** The head must clear a ledge by this many px before the dog can tip onto it. */
const LEDGE_CLEARANCE = 12;
/** Width of the head end that must rest on ground when lying down. */
const HEAD_SUPPORT = 16;

const BODY_COLOR = 0x7b4a24;
const BELLY_COLOR = 0x9a6535;
const EAR_COLOR = 0x4e2e14;
const SEGMENT = 16;

export const MIN_LENGTH = 64;
export const MAX_LENGTH = 448;
const STRETCH_RATE = 170; // px per second

/**
 * Dachshund. A single arcade-physics rectangle is the collision body. Lying
 * down it is `length` wide and `height` tall; standing up it is `height`
 * wide and `length` tall. The visible dog is drawn as a row of segments so
 * the length can change without new art.
 *
 * Stretching works like an inchworm: extending moves the head and keeps the
 * rear in place, retracting moves the rear and keeps the head in place.
 * Upright, the dog stands on its tail and stretches upwards.
 */
export class Dog {
  readonly sprite: Phaser.GameObjects.Rectangle;
  /** Set by the scene: true if the rectangle is free of solid tiles. */
  canOccupy?: (x: number, y: number, w: number, h: number) => boolean;
  /**
   * Set by the scene: y of the top of the nearest ledge ahead whose top lies
   * between minY and maxY, looking up to `reach` px from x in direction dir.
   */
  findLedge?: (x: number, dir: 1 | -1, minY: number, maxY: number, reach: number) => number | null;

  private readonly gfx: Phaser.GameObjects.Graphics;
  private length = 96;
  /** Body thickness. */
  private readonly height = 28;
  private upright = false;
  private facing: 1 | -1 = 1;
  private lastGroundedAt = 0;
  private lastJumpPressedAt = -Infinity;
  private runPhase = 0;
  private stretching = false;

  constructor(private readonly scene: Phaser.Scene, x: number, y: number) {
    this.sprite = scene.add.rectangle(x, y, this.length, this.height, 0xff00ff, 0);
    scene.physics.add.existing(this.sprite);
    const body = this.body;
    body.setCollideWorldBounds(true);
    body.setMaxVelocity(RUN_SPEED, 900);
    body.setDragX(DRAG);

    this.gfx = scene.add.graphics().setDepth(10);
  }

  get body(): Phaser.Physics.Arcade.Body {
    return this.sprite.body as Phaser.Physics.Arcade.Body;
  }

  get currentLength(): number {
    return this.length;
  }

  get facingDir(): 1 | -1 {
    return this.facing;
  }

  /** 0 at minimum length, 1 at maximum. */
  private get stretchRatio(): number {
    return (this.length - MIN_LENGTH) / (MAX_LENGTH - MIN_LENGTH);
  }

  update(time: number, input: DogInput): void {
    const body = this.body;
    const onFloor = body.blocked.down;
    if (onFloor) this.lastGroundedAt = time;
    if (input.jumpPressed) this.lastJumpPressedAt = time;

    if (onFloor) {
      if (input.standPressed) {
        if (this.upright) this.layDown(this.facing);
        else this.standUp();
      } else if (this.upright) {
        if (input.leftPressed) this.layDown(-1);
        else if (input.rightPressed) this.layDown(1);
      }
    }

    // The dog stands still while stretching, and while upright.
    this.stretching = onFloor && input.extend !== input.retract;
    const dir =
      this.upright || this.stretching ? 0 : (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (dir !== 0) {
      body.setAccelerationX(dir * ACCEL);
      this.facing = dir > 0 ? 1 : -1;
    } else {
      body.setAccelerationX(0);
      if (this.upright) body.setVelocityX(0);
    }

    if (this.stretching) {
      const step = (STRETCH_RATE * this.scene.game.loop.delta) / 1000;
      if (input.extend) this.resize(this.length + step, 'rear');
      else this.resize(this.length - step, 'front');
    }

    const canJump = !this.upright && time - this.lastGroundedAt <= COYOTE_MS;
    const wantsJump = time - this.lastJumpPressedAt <= JUMP_BUFFER_MS;
    // A long dog is heavy: the longer the body, the weaker the jump.
    const jumpSpeed = JUMP_SPEED * Phaser.Math.Linear(1, LONG_JUMP_FACTOR, this.stretchRatio);
    if (canJump && wantsJump) {
      body.setVelocityY(jumpSpeed);
      this.lastGroundedAt = -Infinity;
      this.lastJumpPressedAt = -Infinity;
    }
    // Releasing jump early cuts the jump short.
    if (!input.jumpHeld && body.velocity.y < 0) {
      body.setVelocityY(body.velocity.y * (1 - JUMP_CUT * 0.2));
    }

    this.runPhase += Math.abs(body.velocity.x) * 0.0007 * this.scene.game.loop.delta;
    this.draw(onFloor);
  }

  /** Applies a new position and size to the sprite and its physics body. */
  private place(centreX: number, centreY: number, w: number, h: number): void {
    this.sprite.setPosition(centreX, centreY);
    this.sprite.setSize(w, h);
    this.body.setSize(w, h, false);
    this.body.setVelocity(0, 0);
  }

  /**
   * Changes the length while keeping one end fixed. Returns false if nothing
   * changed (limit reached, or the head would go into a wall).
   */
  private resize(next: number, anchor: 'rear' | 'front'): boolean {
    const length = Phaser.Math.Clamp(next, MIN_LENGTH, MAX_LENGTH);
    const delta = length - this.length;
    if (delta === 0) return false;
    const T = this.height;

    if (this.upright) {
      // Standing on its tail: the bottom stays put, the head moves up or down.
      const centreY = this.sprite.y - delta / 2;
      if (delta > 0 && this.canOccupy && !this.canOccupy(this.sprite.x - T / 2, centreY - length / 2, T, length)) {
        return false;
      }
      this.length = length;
      this.sprite.y = centreY;
      this.sprite.setSize(T, length);
      this.body.setSize(T, length, false);
      return true;
    }

    // Extending keeps the rear fixed (centre moves forward); retracting
    // keeps the head fixed (centre also moves forward).
    const centreX = this.sprite.x + (anchor === 'rear' ? 1 : -1) * this.facing * (delta / 2);
    if (delta > 0 && this.canOccupy) {
      const x0 = centreX - length / 2;
      const y0 = this.sprite.y - T / 2;
      if (!this.canOccupy(x0, y0, length, T)) return false;
      // The head never stretches out over thin air.
      if (!this.headSupported(x0, y0 + T, length, this.facing)) return false;
    }
    this.length = length;
    this.sprite.x = centreX;
    this.sprite.setSize(length, T);
    this.body.setSize(length, T, false);
    return true;
  }

  /** True if the head end of a lying dog (rect at x0, bottom y) rests on ground. */
  private headSupported(x0: number, bottom: number, length: number, dir: 1 | -1): boolean {
    if (!this.canOccupy) return true;
    const hx = dir > 0 ? x0 + length - HEAD_SUPPORT : x0;
    return !this.canOccupy(hx, bottom, HEAD_SUPPORT, 2);
  }

  /** Stands the dog up on its tail. Fails if there is no room above. */
  private standUp(): boolean {
    if (!this.canOccupy) return false;
    const L = this.length;
    const T = this.height;
    const f = this.facing;
    const bottom = this.sprite.y + T / 2;
    const tailX = this.sprite.x - f * (L / 2);
    // Try the tail end first, then slide forward until there is ground below.
    for (let s = 0; s <= L; s += 4) {
      const cx = tailX + f * (T / 2 + s);
      if (!this.canOccupy(cx - T / 2, bottom - L, T, L)) continue;
      if (this.canOccupy(cx - T / 2, bottom, T, 2)) continue; // nothing to stand on
      this.upright = true;
      this.place(cx, bottom - L / 2, T, L);
      return true;
    }
    return false;
  }

  /**
   * Tips the dog over in direction `dir`, pivoting on its tail. If a ledge
   * is within reach and the head is above it, the dog lands on the ledge.
   */
  private layDown(dir: 1 | -1): boolean {
    if (!this.canOccupy) return false;
    const L = this.length;
    const T = this.height;
    const cx = this.sprite.x;
    const floorBottom = this.sprite.y + L / 2;
    const headTop = this.sprite.y - L / 2;
    const rearX = cx - dir * (T / 2);

    const candidates: number[] = [];
    const ledge = this.findLedge?.(cx + dir * (T / 2), dir, headTop + LEDGE_CLEARANCE, floorBottom - 8, L);
    if (ledge != null) candidates.push(ledge);
    candidates.push(floorBottom);

    for (const bottom of candidates) {
      const x0 = dir > 0 ? rearX : rearX - L;
      if (!this.canOccupy(x0, bottom - T, L, T)) continue;
      // The head must land on something: a dog too short to span the gap
      // stays upright.
      if (!this.headSupported(x0, bottom, L, dir)) continue;
      this.upright = false;
      this.facing = dir;
      this.place(x0 + L / 2, bottom - T / 2, L, T);
      return true;
    }
    return false;
  }

  private draw(onFloor: boolean): void {
    const g = this.gfx;
    g.clear();

    // Draw around the origin; standing up is the same dog rotated head-up.
    g.setPosition(this.sprite.x, this.sprite.y);
    g.setRotation(this.upright ? -Math.PI / 2 : 0);
    g.setScale(1, this.upright ? this.facing : 1);
    const cx = 0;
    const cy = 0;
    const f = this.upright ? 1 : this.facing;
    const count = Math.max(2, Math.round(this.length / SEGMENT));
    const segW = this.length / count;
    const moving = Math.abs(this.body.velocity.x) > 20;
    const bob = onFloor && moving ? Math.sin(this.runPhase * 2) * 1.5 : 0;

    // Legs (behind the body): front and back pairs, alternating.
    const legY = cy + this.height / 2;
    const frontX = cx + f * (this.length / 2 - 14);
    const backX = cx - f * (this.length / 2 - 14);
    const swing = onFloor && moving ? Math.sin(this.runPhase * 2) * 6 : 0;
    g.fillStyle(EAR_COLOR, 1);
    g.fillRect(frontX - 3 + swing, legY - 8, 6, 8);
    g.fillRect(frontX - 3 - swing + f * 6, legY - 8, 6, 8);
    g.fillRect(backX - 3 - swing, legY - 8, 6, 8);
    g.fillRect(backX - 3 + swing - f * 6, legY - 8, 6, 8);

    // Body segments from tail (i = 0) to head (i = count - 1).
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const x = cx - f * (this.length / 2) + f * (i + 0.5) * segW;
      const wave = onFloor ? 0 : -t * 2;
      const taper = i === 0 ? 0.7 : 1;
      const h = (this.height - 8) * taper;
      g.fillStyle(BODY_COLOR, 1);
      g.fillRoundedRect(x - segW / 2 - 1, cy - h / 2 - 2 + bob + wave, segW + 2, h, 6);
      g.fillStyle(BELLY_COLOR, 1);
      g.fillRect(x - segW / 2, cy + h / 2 - 6 + bob + wave, segW, 3);
    }

    // Head with snout, ear and eye. The head strains forward while stretching.
    const strain = this.stretching ? 2 : 0;
    const headX = cx + f * (this.length / 2);
    const headY = cy - 6 + bob;
    g.fillStyle(BODY_COLOR, 1);
    g.fillRoundedRect(headX - (f > 0 ? 8 : 6) - (f > 0 ? 0 : 6), headY - 9, 20, 18, 6);
    g.fillRoundedRect(headX + f * 8 - (f > 0 ? 0 : 12), headY - 2, 12, 10, 4);
    g.fillStyle(0x111111, 1);
    g.fillCircle(headX + f * (20 + strain), headY - 1, 2.5); // nose
    g.fillCircle(headX + f * 6, headY - 3, 2); // eye
    g.fillStyle(EAR_COLOR, 1);
    g.fillRoundedRect(headX - f * 2 - 4, headY - 4, 8, 16, 4);

    // Tail.
    g.lineStyle(4, BODY_COLOR, 1);
    const tailX = cx - f * (this.length / 2);
    const tailWag = Math.sin(this.runPhase * 3) * 4;
    g.beginPath();
    g.moveTo(tailX, cy - 4);
    g.lineTo(tailX - f * 8, cy - 12 + tailWag);
    g.strokePath();
  }
}
