import Phaser from 'phaser';
import { GROUND_Y, HEIGHT } from '../config';
import { audio } from '../audio/AudioEngine';
import { Circle, FlyingDog, FlyInput } from '../entities/FlyingDog';

const START_LIVES = 3;
const GRAVITY = 1500;
const HIGH_SCORE_KEY = 'makkarakoira-high-score';
/** The dog is hit if a circle overlaps an enemy by more than this fraction. */
const FORGIVENESS = 0.78;
/** Seconds until the game reaches full difficulty. */
const RAMP_SECONDS = 180;
/** Seconds at the start with only sausages and bones, no enemies. */
const SAFE_SECONDS = 12;
/** When each harder enemy first appears, in seconds. */
const BIRDS_AFTER = 45;
const BIG_DOGS_AFTER = 80;

type Keys = Record<'W' | 'A' | 'S' | 'D' | 'SPACE' | 'ENTER' | 'M' | 'P' | 'ESC', Phaser.Input.Keyboard.Key>;

interface IconButton {
  g: Phaser.GameObjects.Graphics;
  /** 0 is the rightmost slot; higher slots are further left. */
  slot: number;
  draw: (g: Phaser.GameObjects.Graphics) => void;
  tap: () => void;
}

interface Pickup {
  img: Phaser.GameObjects.Image;
  kind: 'sausage' | 'bone';
  baseY: number;
  phase: number;
}

type EnemyKind = 'cat' | 'bigdog' | 'bird';
type EnemyState = 'idle' | 'crouch' | 'leap' | 'done';

interface Enemy {
  img: Phaser.GameObjects.Image;
  kind: EnemyKind;
  state: EnemyState;
  timer: number;
  /** Extra leftward speed on top of the world scroll. */
  extraSpeed: number;
  vy: number;
  baseY: number;
  phase: number;
  /** True once the enemy has made its sound. */
  sounded: boolean;
}

export class GameScene extends Phaser.Scene {
  private dog!: FlyingDog;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Keys;

  private clouds!: Phaser.GameObjects.TileSprite;
  private houses!: Phaser.GameObjects.TileSprite;
  private groundTiles!: Phaser.GameObjects.TileSprite;
  private hud!: Phaser.GameObjects.Text;
  private banner?: Phaser.GameObjects.Text;
  private buttons: IconButton[] = [];
  private muteButton?: IconButton;
  private pauseButton?: IconButton;
  private pauseObjects: Phaser.GameObjects.GameObject[] = [];
  private paused = false;
  /** True if the current touch began on a button, so it should not steer the dog. */
  private dragStartedOnButton = false;

  private pickups: Pickup[] = [];
  private enemies: Enemy[] = [];

  private elapsed = 0;
  private score = 0;
  private lives = START_LIVES;
  private distanceToSpawn = 500;
  private over = false;
  private overAt = 0;
  private highScore = 0;
  private pointerPressed = false;

  constructor() {
    super('Game');
  }

  create(): void {
    this.pickups = [];
    this.enemies = [];
    this.elapsed = 0;
    this.score = 0;
    this.lives = START_LIVES;
    this.distanceToSpawn = 700;
    this.over = false;
    this.banner = undefined;
    this.highScore = this.loadHighScore();
    this.pointerPressed = false;
    this.input.off('pointerdown');
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      const button = this.buttonAt(pointer);
      this.dragStartedOnButton = button !== undefined;
      if (button) button.tap();
      else if (this.paused) this.setPaused(false);
      else this.pointerPressed = true;
    });
    this.buttons = [];
    this.pauseObjects = [];
    this.paused = false;
    this.dragStartedOnButton = false;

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

    this.cameras.main.setBackgroundColor('#8fd3f4');
    this.clouds = this.add.tileSprite(0, 0, this.viewWidth, 220, 'cloud').setOrigin(0).setDepth(0);
    this.houses = this.add
      .tileSprite(0, GROUND_Y - 200, this.viewWidth, 200, 'houses')
      .setOrigin(0)
      .setDepth(1);
    this.groundTiles = this.add
      .tileSprite(0, GROUND_Y, this.viewWidth, HEIGHT - GROUND_Y, 'ground')
      .setOrigin(0)
      .setDepth(5);

    this.dog = new FlyingDog(this, 260, 240);
    this.createButtons();
    this.onResize();
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.onResize, this));

    this.hud = this.add
      .text(16, 12, '', { fontSize: '22px', color: '#2b1a0a', fontStyle: 'bold' })
      .setScrollFactor(0)
      .setDepth(100);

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

    this.clouds.tilePositionX += speed * 0.12 * dt;
    this.houses.tilePositionX += speed * 0.35 * dt;
    this.groundTiles.tilePositionX += speed * dt;

    this.dog.update(dt, this.readInput());
    audio.setRotor(this.dog.motion);
    audio.setIntensity(this.difficulty);

    this.distanceToSpawn -= speed * dt;
    if (this.distanceToSpawn <= 0) {
      this.spawnWave();
      this.distanceToSpawn = Phaser.Math.Between(400, 720) * Phaser.Math.Linear(1, 0.65, this.difficulty);
    }

    this.updatePickups(dt, speed);
    this.updateEnemies(dt, speed);

    this.score += (speed * dt) / 25;
    this.updateHud();
  }

  /** Current width of the visible game area in game pixels. */
  private get viewWidth(): number {
    return this.scale.width;
  }

  private onResize(): void {
    const w = this.viewWidth;
    this.clouds.setSize(w, 220);
    this.houses.setSize(w, 200);
    this.groundTiles.setSize(w, HEIGHT - GROUND_Y);
    this.dog.maxX = Math.max(400, w - 200);
    this.banner?.setX(w / 2);
    for (const o of this.pauseObjects) {
      if (o instanceof Phaser.GameObjects.Rectangle) o.setSize(w, HEIGHT);
      else (o as Phaser.GameObjects.Text).setX(w / 2);
    }
    for (const b of this.buttons) b.g.setX(this.buttonX(b.slot));
  }

  private buttonX(slot: number): number {
    return this.viewWidth - 52 - slot * 48;
  }

  private addButton(slot: number, draw: (g: Phaser.GameObjects.Graphics) => void, tap: () => void): IconButton {
    const g = this.add.graphics().setDepth(100).setScrollFactor(0);
    g.setPosition(this.buttonX(slot), 10);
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

  private setPaused(paused: boolean): void {
    if (this.over || paused === this.paused) return;
    this.paused = paused;
    audio.setPaused(paused);
    this.pointerPressed = false;
    if (paused) {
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

  /** 0 at the start, 1 after RAMP_SECONDS. */
  private get difficulty(): number {
    return Math.min(1, this.elapsed / RAMP_SECONDS);
  }

  /** Starts slow and levels off towards about 470 px/s. */
  private scrollSpeed(): number {
    return 190 + 280 * (1 - Math.exp(-this.elapsed / 150));
  }

  private readInput(): FlyInput {
    const { cursors: cur, keys } = this;
    const pointer = this.input.activePointer;
    if (pointer.isDown && !this.dragStartedOnButton) {
      return { x: 0, y: 0, target: { x: pointer.worldX, y: pointer.worldY } };
    }
    return {
      x: (cur.right.isDown || keys.D.isDown ? 1 : 0) - (cur.left.isDown || keys.A.isDown ? 1 : 0),
      y: (cur.down.isDown || keys.S.isDown ? 1 : 0) - (cur.up.isDown || keys.W.isDown ? 1 : 0),
    };
  }

  // ---- Spawning ---------------------------------------------------------

  private spawnWave(): void {
    // At first only collectibles, then enemies become more frequent.
    const enemyChance = Phaser.Math.Linear(0.3, 0.55, this.difficulty);
    if (this.elapsed < SAFE_SECONDS || Math.random() > enemyChance) {
      this.spawnPickups();
      return;
    }

    // New enemy types are introduced one at a time; cats stay the most common.
    const kinds: EnemyKind[] = ['cat', 'cat'];
    if (this.elapsed > BIRDS_AFTER) kinds.push('bird');
    if (this.elapsed > BIG_DOGS_AFTER) kinds.push('bigdog');
    const kind = Phaser.Utils.Array.GetRandom(kinds);

    this.spawnEnemy(kind);
    // Sausages placed above the danger zone reward flying high.
    if (kind === 'cat' && Math.random() < 0.6) {
      this.spawnPickups(this.viewWidth + 200, Phaser.Math.Between(120, 230));
    } else if (kind === 'bigdog' && Math.random() < 0.5) {
      this.spawnPickups(this.viewWidth + 260, Phaser.Math.Between(70, 130));
    }
  }

  /** A row or arc of sausages (and sometimes a bone). */
  private spawnPickups(startX = this.viewWidth + 60, centreY = Phaser.Math.Between(110, 400)): void {
    const count = Phaser.Math.Between(3, 5);
    const arc = Math.random() < 0.5;
    for (let i = 0; i < count; i++) {
      const kind = Math.random() < 0.18 ? 'bone' : 'sausage';
      const y = centreY + (arc ? Math.sin((i / (count - 1)) * Math.PI) * -50 : 0);
      const img = this.add.image(startX + i * 54, y, kind).setDepth(8);
      this.pickups.push({ img, kind, baseY: y, phase: Math.random() * 6 });
    }
  }

  private spawnEnemy(kind: EnemyKind): void {
    const x = this.viewWidth + 90;
    const enemy: Enemy = {
      img: undefined as unknown as Phaser.GameObjects.Image,
      kind,
      state: 'idle',
      timer: 0,
      extraSpeed: 0,
      vy: 0,
      baseY: GROUND_Y + 2,
      phase: Math.random() * 6,
      sounded: false,
    };
    if (kind === 'bird') {
      enemy.baseY = Phaser.Math.Between(90, 330);
      enemy.extraSpeed = Phaser.Math.Linear(90, 150, this.difficulty);
      enemy.img = this.add.image(x, enemy.baseY, 'bird').setDepth(9);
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

      // Only the head and the first segments can grab things.
      if (this.touches(circles.slice(0, 3), { x: p.img.x, y: p.img.y, r: 18 }, 1)) {
        if (p.kind === 'sausage') {
          this.dog.grow(1);
          this.score += 10;
          audio.collect();
        } else {
          this.score += 25;
          audio.bone();
        }
        this.popText(p.img.x, p.img.y, p.kind === 'sausage' ? '+10' : '+25');
        p.img.destroy();
        this.pickups.splice(i, 1);
      } else if (p.img.x < -60) {
        p.img.destroy();
        this.pickups.splice(i, 1);
      }
    }
  }

  private updateEnemies(dt: number, speed: number): void {
    const head = this.dog.headPos;
    const circles = this.dog.hitCircles();

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.img.x -= (speed + e.extraSpeed) * dt;

      if (e.kind === 'bird') {
        e.phase += dt * 3;
        e.img.y = e.baseY + Math.sin(e.phase) * 40;
        if (!e.sounded && e.img.x < this.viewWidth - 40) {
          e.sounded = true;
          audio.chirp();
        }
      } else {
        this.updateGroundEnemy(e, dt, head.x);
      }

      if (!this.dog.invulnerable) {
        const hit = this.enemyCircle(e);
        if (this.touches(circles, hit, FORGIVENESS)) {
          this.onHit();
        }
      }

      if (e.img.x < -160) {
        e.img.destroy();
        this.enemies.splice(i, 1);
      }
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
    this.dog.hurt(2, 2);
    audio.hurt();
    this.cameras.main.shake(180, 0.008);
    if (this.lives <= 0) this.gameOver();
  }

  private gameOver(): void {
    this.over = true;
    this.overAt = this.time.now;
    audio.stopMusic();
    audio.stopRotor();
    audio.gameOver();
    const score = Math.floor(this.score);
    if (score > this.highScore) {
      this.highScore = score;
      this.saveHighScore(score);
    }
    this.banner = this.add
      .text(
        this.viewWidth / 2,
        HEIGHT / 2,
        `Peli ohi\nPisteet: ${score}\nEnnätys: ${this.highScore}\n\nPaina välilyöntiä tai napauta`,
        { fontSize: '36px', color: '#2b1a0a', fontStyle: 'bold', align: 'center' },
      )
      .setOrigin(0.5)
      .setDepth(200);
  }

  private updateGameOver(): void {
    // A short delay stops a key held during the crash from restarting at once.
    if (this.time.now - this.overAt < 600) return;
    const tapped = this.pointerPressed;
    this.pointerPressed = false;
    const pressed =
      Phaser.Input.Keyboard.JustDown(this.keys.SPACE) ||
      Phaser.Input.Keyboard.JustDown(this.keys.ENTER) ||
      tapped;
    if (pressed) this.scene.restart();
  }

  private updateHud(): void {
    const hearts = '\u2665'.repeat(Math.max(0, this.lives));
    const cm = Math.round(this.dog.length / 2);
    this.hud.setText(`${hearts}   Pisteet: ${Math.floor(this.score)}   Pituus: ${cm} cm`);
  }

  private popText(x: number, y: number, text: string, color = '#2b1a0a'): void {
    const t = this.add
      .text(x, y, text, { fontSize: '22px', color, fontStyle: 'bold' })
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

  private loadHighScore(): number {
    try {
      return Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0;
    } catch {
      return 0;
    }
  }

  private saveHighScore(value: number): void {
    try {
      localStorage.setItem(HIGH_SCORE_KEY, String(value));
    } catch {
      // Storage can be unavailable (private mode); the score is just not kept.
    }
  }
}
