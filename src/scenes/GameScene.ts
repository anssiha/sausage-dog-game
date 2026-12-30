import Phaser from 'phaser';
import { audio } from '../audio/AudioEngine';
import { GROUND_Y, HEIGHT } from '../config';
import { Circle, FlyingDog, FlyInput } from '../entities/FlyingDog';
import { Scenery } from '../entities/Scenery';
import { EnemyKind, LEVEL_COUNT, LevelParams, levelParams } from '../levels/levelParams';
import { describeShareResult, shareScore } from '../share';
import { addCoins, ControlMode, loadControlMode, loadHighScore, saveControlMode, saveHighScore, saveLevelStars } from '../storage';
import { addPillButton, controlLabel, isTouchDevice, showNote } from '../ui';

const START_LIVES = 3;
const MAX_LIVES = 5;
const GRAVITY = 1500;
/** The dog is hit if a circle overlaps an enemy by more than this fraction. */
const FORGIVENESS = 0.78;
/** Seconds until the game reaches full difficulty. */
const RAMP_SECONDS = 180;
/** Seconds at the start with only sausages and bones, no enemies. */
const SAFE_SECONDS = 12;
/** When each harder enemy first appears, in seconds. */
const BIRDS_AFTER = 45;
const GULLS_AFTER = 65;
const BIG_DOGS_AFTER = 80;
/** Seconds of play until the first heart appears, and the gap between hearts. */
const FIRST_HEART_AT = 30;
const HEART_GAP: [number, number] = [35, 50];

/** A hit removes this share of the dog's segments (at least two), so a long dog shrinks a lot. */
const HIT_SHRINK = 0.4;
/** In a level, no new enemies appear for this long before the finish line comes into view. */
const END_CLEAR_SECONDS = 1;
/** Share of a level's sausages that earns the collecting star. */
const COLLECT_STAR_SHARE = 0.7;
/** After a game ends, input is ignored for this long so the results are readable. */
const RESTART_DELAY_MS = 1200;
/** How far, in game pixels, the thumb must move to push the stick fully. */
const STICK_RADIUS = 90;
const STICK_DEADZONE = 0.1;

const TEXT_STROKE = { stroke: '#ffffff', strokeThickness: 4 };

type Keys = Record<'W' | 'A' | 'S' | 'D' | 'SPACE' | 'ENTER' | 'M' | 'P' | 'ESC', Phaser.Input.Keyboard.Key>;

interface IconButton {
  g: Phaser.GameObjects.Graphics;
  /** 0 is the rightmost slot; higher slots are further left. */
  slot: number;
  draw: (g: Phaser.GameObjects.Graphics) => void;
  tap: () => void;
}

type PickupKind = 'sausage' | 'bone' | 'golden' | 'heart';

interface Pickup {
  img: Phaser.GameObjects.Image;
  kind: PickupKind;
  baseY: number;
  phase: number;
}

/** For gulls: 'crouch' is the hovering warning, 'leap' is the dive. */
type EnemyState = 'idle' | 'crouch' | 'leap' | 'done';

interface Enemy {
  img: Phaser.GameObjects.Image;
  kind: EnemyKind;
  state: EnemyState;
  timer: number;
  /** Extra leftward speed on top of the world scroll. */
  extraSpeed: number;
  /** Vertical speed (leaps and dives). */
  vy: number;
  /** Horizontal speed on screen during a gull's dive. */
  dx: number;
  baseY: number;
  phase: number;
  /** True once the enemy has made its sound. */
  sounded: boolean;
}

export class GameScene extends Phaser.Scene {
  private dog!: FlyingDog;
  private scenery!: Scenery;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Keys;

  private hud!: Phaser.GameObjects.Text;
  private banner?: Phaser.GameObjects.Text;
  private restartPrompt?: Phaser.GameObjects.Text;
  private shareButton?: Phaser.GameObjects.Text;
  private controlButton?: Phaser.GameObjects.Text;
  private levelsButton?: Phaser.GameObjects.Text;
  private progressGfx!: Phaser.GameObjects.Graphics;
  /** Set when playing a numbered level; undefined in the endless game. */
  private params?: LevelParams;
  private hits = 0;
  private completed = false;
  private finishLine?: Phaser.GameObjects.Image;
  /** Coins collected in this run; they are banked when the run ends. */
  private coins = 0;
  private sausagesSpawned = 0;
  private sausagesCollected = 0;
  private details?: Phaser.GameObjects.Text;
  private controlMode: ControlMode = 'stick';
  private buttons: IconButton[] = [];
  private muteButton?: IconButton;
  private pauseButton?: IconButton;
  /** The floating joystick: where the touch began, and the finger that holds it. */
  private stick?: { pointer: Phaser.Input.Pointer; x: number; y: number };
  private stickGfx!: Phaser.GameObjects.Graphics;
  private pauseObjects: Phaser.GameObjects.GameObject[] = [];
  private paused = false;
  /** True if the current touch began on a button, so it should not steer the dog. */
  private dragStartedOnButton = false;

  private pickups: Pickup[] = [];
  private enemies: Enemy[] = [];

  private elapsed = 0;
  private score = 0;
  private lives = START_LIVES;
  private nextHeartAt = FIRST_HEART_AT;
  private distanceToSpawn = 700;
  private over = false;
  private overAt = 0;
  private highScore = 0;
  private pointerPressed = false;

  constructor() {
    super('Game');
  }

  init(data: { mode?: 'endless' | 'level'; level?: number }): void {
    this.params = data?.mode === 'level' ? levelParams(data.level ?? 1) : undefined;
  }

  create(): void {
    this.pickups = [];
    this.enemies = [];
    this.elapsed = 0;
    this.score = 0;
    this.lives = START_LIVES;
    this.nextHeartAt = this.params ? this.params.heartGap * 0.7 : FIRST_HEART_AT;
    this.distanceToSpawn = 700;
    this.over = false;
    this.hits = 0;
    this.completed = false;
    this.finishLine = undefined;
    this.coins = 0;
    this.sausagesSpawned = 0;
    this.sausagesCollected = 0;
    this.details = undefined;
    this.banner = undefined;
    this.levelsButton = undefined;
    this.restartPrompt = undefined;
    this.shareButton = undefined;
    this.controlButton = undefined;
    this.controlMode = loadControlMode();
    this.highScore = loadHighScore();
    this.pointerPressed = false;
    this.buttons = [];
    this.pauseObjects = [];
    this.paused = false;
    this.dragStartedOnButton = false;
    this.stick = undefined;

    this.input.off('pointerdown');
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      // A press on a text button (such as "Jaa tulos") is not a tap to restart.
      if (over.length > 0) return;
      const button = this.buttonAt(pointer);
      this.dragStartedOnButton = button !== undefined;
      if (button) button.tap();
      else if (this.paused) this.setPaused(false);
      else {
        this.pointerPressed = true;
        // Touch steers with a floating joystick that appears under the thumb,
        // so the finger does not cover the dog.
        if (pointer.wasTouch && this.controlMode === 'stick' && !this.over) this.stick = { pointer, x: pointer.x, y: pointer.y };
      }
    });

    // Pause automatically when the game loses focus or goes to the background.
    const pauseIfPlaying = (): void => {
      if (!this.over && !this.paused) this.setPaused(true);
    };
    this.game.events.on('blur', pauseIfPlaying);
    this.game.events.on('hidden', pauseIfPlaying);
    this.events.once('shutdown', () => {
      this.game.events.off('blur', pauseIfPlaying);
      this.game.events.off('hidden', pauseIfPlaying);
    });

    this.scenery = new Scenery(this);
    this.dog = new FlyingDog(this, 260, 240);
    this.createButtons();
    this.stickGfx = this.add.graphics().setDepth(120).setScrollFactor(0);
    this.onResize();
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.onResize, this));

    this.hud = this.add
      .text(16, 12, '', { fontSize: '22px', color: '#2b1a0a', fontStyle: 'bold', ...TEXT_STROKE })
      .setScrollFactor(0)
      .setDepth(100);
    this.progressGfx = this.add.graphics().setScrollFactor(0).setDepth(100);

    const kb = this.input.keyboard!;
    this.cursors = kb.createCursorKeys();
    this.keys = kb.addKeys('W,A,S,D,SPACE,ENTER,M,P,ESC') as Keys;

    audio.playMusic();
    audio.startRotor();
  }

  update(_time: number, delta: number): void {
    const dt = Math.min(delta, 50) / 1000;

    if (Phaser.Input.Keyboard.JustDown(this.keys.M)) this.toggleMute();
    const pauseKey = Phaser.Input.Keyboard.JustDown(this.keys.P) || Phaser.Input.Keyboard.JustDown(this.keys.ESC);
    if (pauseKey && !this.over) this.setPaused(!this.paused);
    if (this.paused) return;

    if (this.over) {
      this.updateGameOver();
      return;
    }

    this.elapsed += dt;
    const speed = this.scrollSpeed();

    this.scenery.scroll(dt, speed);
    this.scenery.setTime((this.params?.timeOffset ?? 0) + this.elapsed);

    this.dog.update(dt, this.readInput());
    this.drawStick();
    audio.setRotor(this.dog.motion);
    audio.setIntensity(this.difficulty);

    this.distanceToSpawn -= speed * dt;
    const finishAt = this.params ? this.finishAppearsAt(this.params) : Infinity;
    const spawning = this.elapsed < finishAt - END_CLEAR_SECONDS;
    if (this.distanceToSpawn <= 0 && spawning) {
      this.spawnWave();
      this.distanceToSpawn = Phaser.Math.Between(400, 720) * (this.params ? this.params.gapScale : Phaser.Math.Linear(1, 0.65, this.difficulty));
    }
    if (this.elapsed >= this.nextHeartAt && spawning) {
      if (this.lives < MAX_LIVES) this.spawnPickup('heart', this.viewWidth + 60, Phaser.Math.Between(120, 380));
      this.nextHeartAt = this.elapsed + (this.params ? this.params.heartGap * Phaser.Math.FloatBetween(0.9, 1.2) : Phaser.Math.Between(...HEART_GAP));
    }

    this.updatePickups(dt, speed);
    this.updateEnemies(dt, speed);

    this.score += (speed * dt) / 25;
    this.updateHud();
    this.drawProgress();
    if (this.params && !this.finishLine && this.elapsed >= finishAt) {
      this.finishLine = this.add.image(this.viewWidth + 60, 0, 'finish').setOrigin(0.5, 0).setDepth(7);
      this.popText(this.viewWidth - 120, 90, 'MAALI!', '#c0192b');
    }
    if (this.finishLine) {
      this.finishLine.x -= speed * dt;
      if (this.finishLine.x <= this.dog.headPos.x) this.levelComplete(this.params!);
    }
  }

  /** Current width of the visible game area in game pixels. */
  private get viewWidth(): number {
    return this.scale.width;
  }

  private onResize(): void {
    const w = this.viewWidth;
    this.scenery.resize();
    this.dog.maxX = Math.max(400, w - 200);
    this.banner?.setX(w / 2);
    this.restartPrompt?.setX(w / 2);
    this.details?.setX(w / 2);
    this.levelsButton?.setX(w / 2);
    this.shareButton?.setX(w / 2);
    this.controlButton?.setX(w / 2);
    for (const o of this.pauseObjects) {
      if (o instanceof Phaser.GameObjects.Rectangle) o.setSize(w, HEIGHT);
      else (o as Phaser.GameObjects.Text).setX(w / 2);
    }
    for (const b of this.buttons) b.g.setX(this.buttonX(b.slot));
  }

  // ---- Buttons ------------------------------------------------------------

  private buttonX(slot: number): number {
    return this.viewWidth - 52 - slot * 48;
  }

  private addButton(slot: number, drawIcon: (g: Phaser.GameObjects.Graphics) => void, tap: () => void): IconButton {
    const g = this.add.graphics().setDepth(100).setScrollFactor(0);
    g.setPosition(this.buttonX(slot), 10);
    // A light backing keeps the icon readable by day and by night.
    const draw = (gfx: Phaser.GameObjects.Graphics): void => {
      gfx.fillStyle(0xffffff, 0.55);
      gfx.fillRoundedRect(-2, 0, 44, 40, 10);
      drawIcon(gfx);
    };
    draw(g);
    const button = { g, slot, draw, tap };
    this.buttons.push(button);
    return button;
  }

  private createButtons(): void {
    // Slot 0: pause. Slot 1: sound on/off. Slot 2: fullscreen (where supported).
    this.pauseButton = this.addButton(0, (g) => this.drawPauseIcon(g), () => {
      if (!this.over) this.setPaused(!this.paused);
    });
    this.muteButton = this.addButton(1, (g) => this.drawSoundIcon(g), () => this.toggleMute());
    if (!document.fullscreenEnabled) return;
    this.addButton(2, (g) => this.drawFullscreenIcon(g), () => {
      if (this.scale.isFullscreen) {
        this.scale.stopFullscreen();
        return;
      }
      this.scale.startFullscreen();
      // On phones, also lock to landscape (not supported everywhere).
      void (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })
        .lock?.('landscape')
        .catch(() => undefined);
    });
  }

  private toggleMute(): void {
    audio.toggleMute();
    this.redraw(this.muteButton);
  }

  private redraw(button?: IconButton): void {
    if (!button) return;
    button.g.clear();
    button.draw(button.g);
  }

  private drawPauseIcon(g: Phaser.GameObjects.Graphics): void {
    g.fillStyle(0x2b1a0a, 1);
    if (this.paused) {
      g.fillTriangle(10, 6, 10, 34, 34, 20);
    } else {
      g.fillRect(10, 8, 8, 24);
      g.fillRect(24, 8, 8, 24);
    }
  }

  private drawSoundIcon(g: Phaser.GameObjects.Graphics): void {
    g.fillStyle(0x2b1a0a, 1);
    g.fillRect(5, 14, 9, 12);
    g.fillTriangle(14, 14, 27, 5, 27, 35);
    g.fillTriangle(14, 26, 27, 35, 14, 14);
    if (audio.isMuted) {
      g.lineStyle(4, 0xb02a2a, 1);
      g.beginPath().moveTo(31, 14).lineTo(41, 26).moveTo(41, 14).lineTo(31, 26).strokePath();
    } else {
      g.lineStyle(3, 0x2b1a0a, 1);
      g.beginPath().arc(27, 20, 8, -0.9, 0.9).strokePath();
      g.beginPath().arc(27, 20, 14, -0.9, 0.9).strokePath();
    }
  }

  /** Four corner brackets: the usual "fullscreen" icon. */
  private drawFullscreenIcon(g: Phaser.GameObjects.Graphics): void {
    g.lineStyle(3, 0x2b1a0a, 1);
    for (const [x, y, dx, dy] of [[4, 4, 1, 1], [32, 4, -1, 1], [4, 32, 1, -1], [32, 32, -1, -1]]) {
      g.beginPath();
      g.moveTo(x + dx * 10, y);
      g.lineTo(x, y);
      g.lineTo(x, y + dy * 10);
      g.strokePath();
    }
  }

  private buttonAt(pointer: Phaser.Input.Pointer): IconButton | undefined {
    return this.buttons.find(
      (b) => pointer.x >= b.g.x - 4 && pointer.x <= b.g.x + 46 && pointer.y >= b.g.y - 6 && pointer.y <= b.g.y + 46,
    );
  }

  // ---- Pause ---------------------------------------------------------------

  private setPaused(paused: boolean): void {
    if (this.over || paused === this.paused) return;
    this.paused = paused;
    audio.setPaused(paused);
    this.pointerPressed = false;
    if (paused) {
      this.stick = undefined;
      this.stickGfx.clear();
      this.tweens.pauseAll();
      const w = this.viewWidth;
      const dim = this.add
        .rectangle(0, 0, w, HEIGHT, 0x000000, 0.45)
        .setOrigin(0)
        .setScrollFactor(0)
        .setDepth(190);
      const title = this.add
        .text(w / 2, HEIGHT / 2 - 24, 'Tauko', { fontSize: '64px', color: '#ffffff', fontStyle: 'bold' })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(191);
      const hint = this.add
        .text(w / 2, HEIGHT / 2 + 34, 'Jatka napauttamalla tai painamalla P', { fontSize: '24px', color: '#ffffff' })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(191);
      this.pauseObjects = [dim, title, hint];
    } else {
      this.tweens.resumeAll();
      for (const o of this.pauseObjects) o.destroy();
      this.pauseObjects = [];
    }
    this.redraw(this.pauseButton);
  }

  // ---- Difficulty and input --------------------------------------------------

  /** 0 at the start, 1 after RAMP_SECONDS. */
  private get difficulty(): number {
    if (this.params) return this.params.difficulty;
    return Math.min(1, this.elapsed / RAMP_SECONDS);
  }

  /** Starts slow and levels off towards about 470 px/s. */
  private scrollSpeed(): number {
    if (this.params) return this.params.speed;
    return 190 + 280 * (1 - Math.exp(-this.elapsed / 150));
  }

  private readInput(): FlyInput {
    const { cursors: cur, keys } = this;
    const pointer = this.input.activePointer;

    const stick = this.stickVector();
    if (stick) return stick;

    // A mouse always flies the dog straight to the pointer, since a cursor is
    // small. A finger does so only in the "direct" mode.
    const direct = !pointer.wasTouch || this.controlMode === 'direct';
    if (pointer.isDown && direct && !this.dragStartedOnButton) {
      return { x: 0, y: 0, target: { x: pointer.worldX, y: pointer.worldY } };
    }
    return {
      x: (cur.right.isDown || keys.D.isDown ? 1 : 0) - (cur.left.isDown || keys.A.isDown ? 1 : 0),
      y: (cur.down.isDown || keys.S.isDown ? 1 : 0) - (cur.up.isDown || keys.W.isDown ? 1 : 0),
    };
  }

  /** The thumb's offset from where it first touched, as a vector of length 0..1. */
  private stickVector(): { x: number; y: number } | undefined {
    const stick = this.stick;
    if (!stick) return undefined;
    if (!stick.pointer.isDown) {
      this.stick = undefined;
      return undefined;
    }
    let x = (stick.pointer.x - stick.x) / STICK_RADIUS;
    let y = (stick.pointer.y - stick.y) / STICK_RADIUS;
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    return length < STICK_DEADZONE ? { x: 0, y: 0 } : { x, y };
  }

  private drawStick(): void {
    const g = this.stickGfx;
    g.clear();
    const stick = this.stick;
    const vector = this.stickVector();
    if (!stick || !vector || this.over) return;
    // The ring marks where the touch began; the knob follows the thumb.
    g.fillStyle(0xffffff, 0.22).fillCircle(stick.x, stick.y, STICK_RADIUS);
    g.lineStyle(3, 0x2b1a0a, 0.35).strokeCircle(stick.x, stick.y, STICK_RADIUS);
    const knobX = stick.x + vector.x * STICK_RADIUS;
    const knobY = stick.y + vector.y * STICK_RADIUS;
    g.fillStyle(0xffffff, 0.75).fillCircle(knobX, knobY, 26);
    g.lineStyle(3, 0x2b1a0a, 0.45).strokeCircle(knobX, knobY, 26);
  }

  // ---- Spawning ---------------------------------------------------------

  private spawnWave(): void {
    // At first only collectibles, then enemies become more frequent.
    const enemyChance = this.params ? this.params.enemyChance : Phaser.Math.Linear(0.3, 0.55, this.difficulty);
    const safeSeconds = this.params ? this.params.safeSeconds : SAFE_SECONDS;
    if (this.elapsed < safeSeconds || Math.random() > enemyChance) {
      this.spawnPickups();
      return;
    }

    // New enemy types are introduced one at a time; cats stay the most common.
    let kinds: EnemyKind[] = ['cat', 'cat'];
    if (this.params) kinds = this.params.kinds;
    else {
      if (this.elapsed > BIRDS_AFTER) kinds.push('bird');
      if (this.elapsed > GULLS_AFTER) kinds.push('gull');
      if (this.elapsed > BIG_DOGS_AFTER) kinds.push('bigdog');
    }
    const kind = Phaser.Utils.Array.GetRandom(kinds);

    this.spawnEnemy(kind);
    // Later levels sometimes send a second, different enemy along with the first.
    const others = kinds.filter((k) => k !== kind);
    if (this.params && others.length > 0 && Math.random() < this.params.comboChance) {
      this.spawnEnemy(Phaser.Utils.Array.GetRandom(others), Phaser.Math.Between(0, 160));
    }
    // Sausages placed above the danger zone reward flying high.
    if (kind === 'cat' && Math.random() < 0.6) {
      this.spawnPickups(this.viewWidth + 200, Phaser.Math.Between(120, 230));
    } else if (kind === 'bigdog' && Math.random() < 0.5) {
      this.spawnPickups(this.viewWidth + 260, Phaser.Math.Between(70, 130));
    }
  }

  /** A row or arc of sausages, with the odd bone or golden sausage. */
  private spawnPickups(startX = this.viewWidth + 60, centreY = Phaser.Math.Between(110, 400)): void {
    const count = Phaser.Math.Between(3, 5);
    const arc = Math.random() < 0.5;
    for (let i = 0; i < count; i++) {
      const roll = Math.random();
      const kind: PickupKind = roll < 0.05 ? 'golden' : roll < 0.2 ? 'bone' : 'sausage';
      const y = centreY + (arc ? Math.sin((i / (count - 1)) * Math.PI) * -50 : 0);
      this.spawnPickup(kind, startX + i * 54, y);
    }
  }

  private spawnPickup(kind: PickupKind, x: number, y: number): void {
    if (kind === 'sausage' || kind === 'golden') this.sausagesSpawned++;
    const img = this.add.image(x, y, kind).setDepth(8);
    this.pickups.push({ img, kind, baseY: y, phase: Math.random() * 6 });
  }

  private spawnEnemy(kind: EnemyKind, offsetX = 0): void {
    const x = this.viewWidth + 90 + offsetX;
    const enemy: Enemy = {
      img: undefined as unknown as Phaser.GameObjects.Image,
      kind,
      state: 'idle',
      timer: 0,
      extraSpeed: 0,
      vy: 0,
      dx: 0,
      baseY: GROUND_Y + 2,
      phase: Math.random() * 6,
      sounded: false,
    };
    if (kind === 'bird') {
      enemy.baseY = Phaser.Math.Between(90, 330);
      enemy.extraSpeed = Phaser.Math.Linear(90, 150, this.difficulty);
      enemy.img = this.add.image(x, enemy.baseY, 'bird').setDepth(9);
    } else if (kind === 'gull') {
      enemy.baseY = Phaser.Math.Between(70, 200);
      enemy.extraSpeed = 70;
      enemy.img = this.add.image(x, enemy.baseY, 'gull').setDepth(9);
    } else {
      enemy.img = this.add.image(x, enemy.baseY, kind).setOrigin(0.5, 1).setDepth(9);
    }
    this.enemies.push(enemy);
  }

  // ---- Updating ---------------------------------------------------------

  private updatePickups(dt: number, speed: number): void {
    const circles = this.dog.hitCircles();
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.phase += dt * 4;
      p.img.x -= speed * dt;
      p.img.y = p.baseY + Math.sin(p.phase) * 4;
      if (p.kind === 'heart') p.img.setScale(1 + Math.sin(p.phase * 1.5) * 0.1);

      // Only the head and the first segments can grab things.
      if (this.touches(circles.slice(0, 3), { x: p.img.x, y: p.img.y, r: 18 }, 1)) {
        this.collect(p);
        p.img.destroy();
        this.pickups.splice(i, 1);
      } else if (p.img.x < -60) {
        p.img.destroy();
        this.pickups.splice(i, 1);
      }
    }
  }

  private collect(p: Pickup): void {
    const { x, y } = p.img;
    switch (p.kind) {
      case 'sausage':
        this.dog.grow(1);
        this.score += 10;
        this.coins += 1;
        this.sausagesCollected++;
        audio.collect();
        this.popText(x, y, '+10');
        this.burst(x, y, 0xd96a50, 6, 40);
        break;
      case 'bone':
        this.score += 25;
        this.coins += 2;
        audio.bone();
        this.popText(x, y, '+25');
        this.burst(x, y, 0xffffff, 8, 50);
        break;
      case 'golden':
        this.dog.grow(2);
        this.score += 50;
        this.coins += 5;
        this.sausagesCollected++;
        audio.golden();
        this.popText(x, y, '+50', '#8a5a00');
        this.burst(x, y, 0xffd54a, 14, 70);
        break;
      case 'heart':
        this.lives = Math.min(MAX_LIVES, this.lives + 1);
        audio.life();
        this.popText(x, y, '+1 \u2665', '#c0192b');
        this.burst(x, y, 0xe63946, 14, 70);
        this.tweens.add({ targets: this.hud, scale: 1.25, duration: 120, yoyo: true });
        break;
    }
  }

  private updateEnemies(dt: number, speed: number): void {
    const head = this.dog.headPos;
    const circles = this.dog.hitCircles();

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      // A gull hovers in place while warning and dives in screen space.
      const stationary = e.kind === 'gull' && e.state !== 'idle';
      if (!stationary) e.img.x -= (speed + e.extraSpeed) * dt;

      if (e.kind === 'bird') {
        e.phase += dt * 3;
        e.img.y = e.baseY + Math.sin(e.phase) * 40;
        if (!e.sounded && e.img.x < this.viewWidth - 40) {
          e.sounded = true;
          audio.chirp();
        }
      } else if (e.kind === 'gull') {
        this.updateGull(e, dt, head);
      } else {
        this.updateGroundEnemy(e, dt, head.x);
      }

      if (!this.dog.invulnerable) {
        const hit = this.enemyCircle(e);
        if (this.touches(circles, hit, FORGIVENESS)) {
          this.onHit();
        }
      }

      const gone = e.img.x < -160 || e.img.x > this.viewWidth + 500 || e.img.y > GROUND_Y + 40;
      if (gone) {
        e.img.destroy();
        this.enemies.splice(i, 1);
      }
    }
  }

  /** A gull glides in, hovers and flashes a warning, then dives at the dog. */
  private updateGull(e: Enemy, dt: number, head: { x: number; y: number }): void {
    switch (e.state) {
      case 'idle':
        e.phase += dt * 3;
        e.img.y = e.baseY + Math.sin(e.phase) * 18;
        if (e.img.x - head.x < 520 && e.img.x < this.viewWidth - 60) {
          e.state = 'crouch';
          e.timer = 0.7;
          this.popText(e.img.x, e.img.y - 40, '!', '#c0192b');
          audio.gull();
        }
        break;
      case 'crouch':
        e.timer -= dt;
        e.img.setTint(Math.floor(this.elapsed * 20) % 2 ? 0xff8888 : 0xffffff);
        if (e.timer <= 0) {
          // Aim at where the dog is right now; the player can still dodge.
          const dx = head.x - e.img.x;
          const dy = head.y - e.img.y;
          const len = Math.hypot(dx, dy) || 1;
          const dive = Phaser.Math.Linear(380, 470, this.difficulty);
          e.dx = (dx / len) * dive;
          e.vy = (dy / len) * dive;
          e.img.clearTint();
          e.img.setRotation(Math.atan2(e.vy, e.dx) - Math.PI);
          e.state = 'leap';
        }
        break;
      case 'leap':
        e.img.x += e.dx * dt;
        e.img.y += e.vy * dt;
        break;
      case 'done':
        break;
    }
  }

  /** Cats and big dogs wait, crouch, then leap when the dog gets close. */
  private updateGroundEnemy(e: Enemy, dt: number, dogX: number): void {
    const big = e.kind === 'bigdog';
    switch (e.state) {
      case 'idle':
        if (e.img.x - dogX < (big ? 620 : 430)) {
          e.state = 'crouch';
          e.timer = big ? 0.75 : 0.3;
          if (big) {
            this.popText(e.img.x, e.img.y - 110, 'WOOF!', '#7a1d1d');
            audio.woof();
          }
        }
        break;
      case 'crouch':
        e.timer -= dt;
        e.img.setScale(1.08, 0.82);
        e.img.x += Math.sin(this.elapsed * 60) * 1.2;
        if (e.timer <= 0) {
          e.state = 'leap';
          e.vy = big ? -830 : Phaser.Math.Linear(-600, -760, this.difficulty);
          e.extraSpeed = big ? 90 : Phaser.Math.Linear(90, 130, this.difficulty);
          e.img.setScale(1, 1.1);
          if (!big) audio.meow();
          this.burst(e.img.x, GROUND_Y, 0xc8b79a, 5, 30);
        }
        break;
      case 'leap':
        e.vy += GRAVITY * dt;
        e.img.y += e.vy * dt;
        if (e.img.y >= e.baseY) {
          e.img.y = e.baseY;
          e.state = 'done';
          e.extraSpeed = 0;
          e.img.setScale(1, 1);
          this.burst(e.img.x, GROUND_Y, 0xc8b79a, big ? 12 : 6, big ? 70 : 40);
          if (big) {
            audio.thud();
            this.cameras.main.shake(120, 0.004);
          }
        }
        break;
      case 'done':
        break;
    }
  }

  private enemyCircle(e: Enemy): Circle {
    switch (e.kind) {
      case 'cat':
        return { x: e.img.x, y: e.img.y - 22, r: 24 };
      case 'bigdog':
        return { x: e.img.x, y: e.img.y - 44, r: 42 };
      case 'bird':
        return { x: e.img.x, y: e.img.y, r: 16 };
      case 'gull':
        return { x: e.img.x, y: e.img.y, r: 18 };
    }
  }

  /** True if any circle overlaps the target; `k` < 1 makes it more lenient. */
  private touches(circles: Circle[], target: Circle, k: number): boolean {
    for (const c of circles) {
      if (Math.hypot(c.x - target.x, c.y - target.y) < (c.r + target.r) * k) return true;
    }
    return false;
  }

  // ---- Hits, score, game over --------------------------------------------

  private onHit(): void {
    this.lives--;
    this.hits++;
    const head = this.dog.headPos;
    const lost = Math.max(2, Math.ceil(this.dog.segmentCount * HIT_SHRINK));
    this.dog.hurt(lost, 2);
    audio.hurt();
    this.cameras.main.shake(180, 0.008);
    this.cameras.main.flash(150, 255, 90, 90);
    this.burst(head.x, head.y, 0x7b4a24, 12, 90);
    if (this.lives <= 0) this.gameOver();
  }

  private gameOver(): void {
    this.over = true;
    this.overAt = this.time.now;
    this.stick = undefined;
    this.stickGfx.clear();
    // A tap made while playing must not count as a tap to restart.
    this.pointerPressed = false;
    audio.stopMusic();
    audio.stopRotor();
    audio.gameOver();
    if (this.params) {
      this.showLevelResult(`Kenttä ${this.params.level}\nEi onnistunut`, [this.bankCoins()], 'Yritä uudelleen: välilyönti tai napauta');
      return;
    }
    const coinLine = this.bankCoins();
    const score = Math.floor(this.score);
    const isRecord = score > this.highScore;
    if (isRecord) {
      this.highScore = score;
      saveHighScore(score);
    }
    this.banner = this.add
      .text(
        this.viewWidth / 2,
        HEIGHT / 2,
        `Peli ohi\nPisteet: ${score}\n${isRecord ? 'Uusi ennätys!' : `Ennätys: ${this.highScore}`}\n${coinLine}`,
        { fontSize: '36px', color: '#2b1a0a', fontStyle: 'bold', align: 'center', ...TEXT_STROKE },
      )
      .setOrigin(0.5)
      .setDepth(200);
    this.banner.setY(HEIGHT / 2 - 70);

    // The restart prompt appears once restarting is possible.
    this.restartPrompt = this.add
      .text(this.viewWidth / 2, 330, 'Paina välilyöntiä tai napauta', {
        fontSize: '30px',
        color: '#2b1a0a',
        fontStyle: 'bold',
        ...TEXT_STROKE,
      })
      .setOrigin(0.5)
      .setDepth(200)
      .setAlpha(0);
    this.tweens.add({ targets: this.restartPrompt, alpha: 1, delay: RESTART_DELAY_MS, duration: 300 });

    this.shareButton = addPillButton(this, this.viewWidth / 2, 410, 'Jaa tulos', () => {
      void shareScore(score, isRecord).then((result) => {
        const note = describeShareResult(result);
        if (note) showNote(this, this.viewWidth / 2, 506, note);
      });
    });

    this.addControlButton(458);
  }

  /** When the finish line enters from the right, so the dog reaches it as the level's duration runs out. */
  private finishAppearsAt(params: LevelParams): number {
    return params.duration - (this.viewWidth + 60 - this.dog.headPos.x) / params.speed;
  }

  /** Reached the goal of a numbered level. */
  private levelComplete(params: LevelParams): void {
    this.over = true;
    this.completed = true;
    this.overAt = this.time.now;
    this.stick = undefined;
    this.stickGfx.clear();
    this.pointerPressed = false;
    audio.stopMusic();
    audio.stopRotor();
    audio.golden();
    // One star each for clearing the level, for at most one hit, and for collecting most sausages.
    const fewHits = this.hits <= 1;
    const collectedEnough = this.sausagesSpawned === 0 || this.sausagesCollected / this.sausagesSpawned >= COLLECT_STAR_SHARE;
    const rating = 1 + (fewHits ? 1 : 0) + (collectedEnough ? 1 : 0);
    saveLevelStars(params.level, LEVEL_COUNT, rating);
    const star = (earned: boolean): string => (earned ? '\u2605' : '\u2606');
    const last = params.level >= LEVEL_COUNT;
    this.showLevelResult(
      `Kenttä ${params.level} läpi!${last ? '\nKaikki kentät läpäisty!' : ''}`,
      [
        `${star(true)} Kenttä läpi`,
        `${star(fewHits)} Enintään yksi osuma`,
        `${star(collectedEnough)} ${Math.round(COLLECT_STAR_SHARE * 100)} % makkaroista (${this.sausagesCollected}/${this.sausagesSpawned})`,
        this.bankCoins(),
      ],
      last ? 'Takaisin kenttiin: välilyönti tai napauta' : 'Seuraava kenttä: välilyönti tai napauta',
    );
    this.burst(this.dog.headPos.x, this.dog.headPos.y, 0xffd54a, 24, 120);
  }

  /** The end screen of a numbered level, whether cleared or failed. */
  private showLevelResult(title: string, lines: string[], prompt: string): void {
    this.banner = this.add
      .text(this.viewWidth / 2, title.includes('\n') ? 100 : 80, title, { fontSize: '40px', color: '#2b1a0a', fontStyle: 'bold', align: 'center', ...TEXT_STROKE })
      .setOrigin(0.5)
      .setDepth(200);
    this.details = this.add
      .text(this.viewWidth / 2, 220, lines.join('\n'), { fontSize: '24px', color: '#2b1a0a', fontStyle: 'bold', align: 'center', lineSpacing: 6, ...TEXT_STROKE })
      .setOrigin(0.5)
      .setDepth(200);
    this.restartPrompt = this.add
      .text(this.viewWidth / 2, 340, prompt, { fontSize: '28px', color: '#2b1a0a', fontStyle: 'bold', ...TEXT_STROKE })
      .setOrigin(0.5)
      .setDepth(200)
      .setAlpha(0);
    this.tweens.add({ targets: this.restartPrompt, alpha: 1, delay: RESTART_DELAY_MS, duration: 300 });
    this.levelsButton = addPillButton(this, this.viewWidth / 2, 410, 'Kentät', () => this.scene.start('Levels'));
    this.addControlButton(458);
  }

  /** Adds this run's coins to the saved total and describes them. */
  private bankCoins(): string {
    const total = addCoins(this.coins);
    return `Kolikoita +${this.coins} (yhteensä ${total})`;
  }

  private addControlButton(y: number): void {
    if (!isTouchDevice()) return;
    this.controlButton = addPillButton(this, this.viewWidth / 2, y, controlLabel(this.controlMode), () => {
      this.controlMode = this.controlMode === 'stick' ? 'direct' : 'stick';
      saveControlMode(this.controlMode);
      this.controlButton?.setText(controlLabel(this.controlMode));
    });
  }

  /** Starts the next game: the same level again, the next one after a win, or a new endless run. */
  private proceed(): void {
    const params = this.params;
    if (!params) {
      this.scene.restart({ mode: 'endless' });
    } else if (this.completed && params.level >= LEVEL_COUNT) {
      this.scene.start('Levels');
    } else {
      this.scene.restart({ mode: 'level', level: this.completed ? params.level + 1 : params.level });
    }
  }

  private drawProgress(): void {
    const g = this.progressGfx;
    g.clear();
    if (!this.params) return;
    const width = this.viewWidth - 176;
    const done = Math.min(1, this.elapsed / this.params.duration);
    g.fillStyle(0xffffff, 0.5).fillRoundedRect(16, 46, width, 8, 4);
    g.fillStyle(0x3d8c40, 1).fillRoundedRect(16, 46, Math.max(8, width * done), 8, 4);
  }

  private updateGameOver(): void {
    // Read (and so clear) all input every frame, but only act on it once the
    // delay is over: taps and key presses made during the crash are ignored.
    const tapped = this.pointerPressed;
    this.pointerPressed = false;
    const key = Phaser.Input.Keyboard.JustDown(this.keys.SPACE) || Phaser.Input.Keyboard.JustDown(this.keys.ENTER);
    if (this.time.now - this.overAt < RESTART_DELAY_MS) return;
    if (tapped || key) this.proceed();
  }

  private updateHud(): void {
    const hearts = '\u2665'.repeat(Math.max(0, this.lives));
    const cm = Math.round(this.dog.length / 2);
    const middle = this.params ? `Kenttä ${this.params.level}` : `Pisteet: ${Math.floor(this.score)}`;
    this.hud.setText(`${hearts}   ${middle}   Pituus: ${cm} cm   Kolikot: ${this.coins}`);
  }

  // ---- Effects ----------------------------------------------------------------

  private popText(x: number, y: number, text: string, color = '#2b1a0a'): void {
    const t = this.add
      .text(x, y, text, { fontSize: '22px', color, fontStyle: 'bold', ...TEXT_STROKE })
      .setOrigin(0.5)
      .setDepth(50);
    this.tweens.add({
      targets: t,
      y: y - 36,
      alpha: 0,
      duration: 700,
      onComplete: () => t.destroy(),
    });
  }

  /** A small puff of particles flying outwards and fading. */
  private burst(x: number, y: number, color: number, count: number, spread: number): void {
    for (let i = 0; i < count; i++) {
      const dot = this.add.circle(x, y, Phaser.Math.Between(2, 5), color).setDepth(30);
      const angle = Math.random() * Math.PI * 2;
      const distance = spread * (0.4 + Math.random() * 0.6);
      this.tweens.add({
        targets: dot,
        x: x + Math.cos(angle) * distance,
        y: y + Math.sin(angle) * distance,
        alpha: 0,
        scale: 0.3,
        duration: Phaser.Math.Between(300, 550),
        onComplete: () => dot.destroy(),
      });
    }
  }
}
