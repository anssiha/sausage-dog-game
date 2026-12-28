import Phaser from 'phaser';
import { GROUND_Y, HEIGHT, WIDTH } from '../config';
import { Circle, FlyingDog, FlyInput } from '../entities/FlyingDog';

const START_LIVES = 3;
const GRAVITY = 1500;
const HIGH_SCORE_KEY = 'makkarakoira-high-score';
/** The dog is hit if a circle overlaps an enemy by more than this fraction. */
const FORGIVENESS = 0.85;

type Keys = Record<'W' | 'A' | 'S' | 'D' | 'SPACE' | 'ENTER', Phaser.Input.Keyboard.Key>;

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
    this.distanceToSpawn = 500;
    this.over = false;
    this.banner = undefined;
    this.highScore = this.loadHighScore();
    this.pointerPressed = false;
    this.input.off('pointerdown');
    this.input.on('pointerdown', () => {
      this.pointerPressed = true;
    });

    this.cameras.main.setBackgroundColor('#8fd3f4');
    this.clouds = this.add.tileSprite(0, 0, WIDTH, 220, 'cloud').setOrigin(0).setDepth(0);
    this.houses = this.add.tileSprite(0, GROUND_Y - 200, WIDTH, 200, 'houses').setOrigin(0).setDepth(1);
    this.groundTiles = this.add
      .tileSprite(0, GROUND_Y, WIDTH, HEIGHT - GROUND_Y, 'ground')
      .setOrigin(0)
      .setDepth(5);

    this.dog = new FlyingDog(this, 260, 240);

    this.hud = this.add
      .text(16, 12, '', { fontSize: '22px', color: '#2b1a0a', fontStyle: 'bold' })
      .setScrollFactor(0)
      .setDepth(100);

    const kb = this.input.keyboard!;
    this.cursors = kb.createCursorKeys();
    this.keys = kb.addKeys('W,A,S,D,SPACE,ENTER') as Keys;
  }

  update(_time: number, delta: number): void {
    const dt = Math.min(delta, 50) / 1000;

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

    this.distanceToSpawn -= speed * dt;
    if (this.distanceToSpawn <= 0) {
      this.spawnWave();
      const difficulty = Math.min(1, this.elapsed / 90);
      this.distanceToSpawn = Phaser.Math.Between(340, 640) * Phaser.Math.Linear(1, 0.62, difficulty);
    }

    this.updatePickups(dt, speed);
    this.updateEnemies(dt, speed);

    this.score += (speed * dt) / 25;
    this.updateHud();
  }

  private scrollSpeed(): number {
    return 260 + Math.min(300, this.elapsed * 4.5);
  }

  private readInput(): FlyInput {
    const { cursors: cur, keys } = this;
    const pointer = this.input.activePointer;
    if (pointer.isDown) {
      return { x: 0, y: 0, target: { x: pointer.worldX, y: pointer.worldY } };
    }
    return {
      x: (cur.right.isDown || keys.D.isDown ? 1 : 0) - (cur.left.isDown || keys.A.isDown ? 1 : 0),
      y: (cur.down.isDown || keys.S.isDown ? 1 : 0) - (cur.up.isDown || keys.W.isDown ? 1 : 0),
    };
  }

  // ---- Spawning ---------------------------------------------------------

  private spawnWave(): void {
    const roll = Math.random();
    const late = this.elapsed > 20;
    if (roll < 0.5) {
      this.spawnPickups();
    } else if (roll < 0.72 || !late) {
      this.spawnEnemy('cat');
      if (Math.random() < 0.6) this.spawnPickups(WIDTH + 200, Phaser.Math.Between(120, 230));
    } else if (roll < 0.88) {
      this.spawnEnemy('bird');
    } else {
      this.spawnEnemy('bigdog');
      if (Math.random() < 0.5) this.spawnPickups(WIDTH + 260, Phaser.Math.Between(70, 130));
    }
  }

  /** A row or arc of sausages (and sometimes a bone). */
  private spawnPickups(startX = WIDTH + 60, centreY = Phaser.Math.Between(110, 400)): void {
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
    const x = WIDTH + 90;
    const enemy: Enemy = {
      img: undefined as unknown as Phaser.GameObjects.Image,
      kind,
      state: 'idle',
      timer: 0,
      extraSpeed: 0,
      vy: 0,
      baseY: GROUND_Y + 2,
      phase: Math.random() * 6,
    };
    if (kind === 'bird') {
      enemy.baseY = Phaser.Math.Between(90, 330);
      enemy.extraSpeed = 150;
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
        } else {
          this.score += 25;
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
          if (big) this.popText(e.img.x, e.img.y - 110, 'WOOF!', '#7a1d1d');
        }
        break;
      case 'crouch':
        e.timer -= dt;
        e.img.setScale(1.08, 0.82);
        e.img.x += Math.sin(this.elapsed * 60) * 1.2;
        if (e.timer <= 0) {
          e.state = 'leap';
          e.vy = big ? -830 : -760;
          e.extraSpeed = big ? 90 : 130;
          e.img.setScale(1, 1.1);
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
    this.dog.hurt(2, 1.6);
    this.cameras.main.shake(180, 0.008);
    if (this.lives <= 0) this.gameOver();
  }

  private gameOver(): void {
    this.over = true;
    this.overAt = this.time.now;
    const score = Math.floor(this.score);
    if (score > this.highScore) {
      this.highScore = score;
      this.saveHighScore(score);
    }
    this.banner = this.add
      .text(
        WIDTH / 2,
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
