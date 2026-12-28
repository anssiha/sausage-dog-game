import Phaser from 'phaser';
import { Dog, DogInput } from '../entities/Dog';
import { buildTestLevel, COLS, ROWS, TILE } from '../levels/testLevel';

type Keys = Record<'W' | 'A' | 'D' | 'SPACE' | 'X' | 'Z' | 'C' | 'R', Phaser.Input.Keyboard.Key>;

export class LevelScene extends Phaser.Scene {
  private dog!: Dog;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Keys;
  private hud!: Phaser.GameObjects.Text;
  private solid = new Set<number>();
  private finished = false;

  constructor() {
    super('Level');
  }

  create(): void {
    this.solid.clear();
    this.finished = false;

    const level = buildTestLevel();
    const worldW = COLS * TILE;
    const worldH = ROWS * TILE;

    this.physics.world.setBounds(0, 0, worldW, worldH + 200);
    this.cameras.main.setBounds(0, 0, worldW, worldH);

    const ground = this.physics.add.staticGroup();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (level.grid[r][c] !== '#') continue;
        this.solid.add(r * COLS + c);
        const airAbove = r > 0 && level.grid[r - 1][c] === '.';
        const tile = this.add.image(c * TILE + TILE / 2, r * TILE + TILE / 2, airAbove ? 'grass' : 'ground');
        ground.add(tile);
      }
    }

    this.dog = new Dog(this, level.spawn.x, level.spawn.y);
    this.dog.canOccupy = (x, y, w, h) => this.isFree(x, y, w, h);
    this.dog.findLedge = (x, dir, minY, maxY, reach) => this.findLedge(x, dir, minY, maxY, reach);
    this.physics.add.collider(this.dog.sprite, ground);

    const goal = this.physics.add.staticImage(level.goal.x, level.goal.y, 'bone');
    this.physics.add.overlap(this.dog.sprite, goal, () => this.finish());

    this.hud = this.add
      .text(16, 12, '', { fontSize: '20px', color: '#3b2410', fontStyle: 'bold' })
      .setScrollFactor(0)
      .setDepth(100);
    this.add
      .text(16, 40, 'X venytä   Z kutista   C pystyyn / maahan   \u2191 / väli hyppy   R alusta', {
        fontSize: '14px',
        color: '#3b2410',
      })
      .setScrollFactor(0)
      .setDepth(100);

    this.cameras.main.startFollow(this.dog.sprite, true, 0.1, 0.1);

    const kb = this.input.keyboard!;
    this.cursors = kb.createCursorKeys();
    this.keys = kb.addKeys('W,A,D,SPACE,X,Z,C,R') as Keys;
  }

  update(time: number): void {
    const { cursors: cur, keys } = this;
    const jumpKeys = [cur.up, cur.space, keys.W, keys.SPACE];
    const input: DogInput = {
      left: cur.left.isDown || keys.A.isDown,
      right: cur.right.isDown || keys.D.isDown,
      jumpHeld: jumpKeys.some((k) => k.isDown),
      jumpPressed: jumpKeys.some((k) => Phaser.Input.Keyboard.JustDown(k)),
      extend: keys.X.isDown,
      retract: keys.Z.isDown || cur.shift.isDown,
      standPressed: Phaser.Input.Keyboard.JustDown(keys.C),
      leftPressed: Phaser.Input.Keyboard.JustDown(cur.left) || Phaser.Input.Keyboard.JustDown(keys.A),
      rightPressed: Phaser.Input.Keyboard.JustDown(cur.right) || Phaser.Input.Keyboard.JustDown(keys.D),
    };
    this.dog.update(time, input);

    this.hud.setText(`Pituus: ${Math.round(this.dog.currentLength / 2)} cm`);

    // Fell into a gap, or pressed R: restart.
    if (this.dog.sprite.y > ROWS * TILE + 100 || Phaser.Input.Keyboard.JustDown(keys.R)) {
      this.scene.restart();
    }
  }

  /** True if the rectangle overlaps no solid tile. Edges are inset by 1 px. */
  private isFree(x: number, y: number, w: number, h: number): boolean {
    const c0 = Math.floor((x + 1) / TILE);
    const c1 = Math.floor((x + w - 1) / TILE);
    const r0 = Math.floor((y + 1) / TILE);
    const r1 = Math.floor((y + h - 1) / TILE);
    // Outside the level at the top or sides counts as blocked.
    if (r0 < 0 || c0 < 0 || c1 >= COLS) return false;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (this.solid.has(r * COLS + c)) return false;
      }
    }
    return true;
  }

  /**
   * Looks ahead from x in direction dir (up to `reach` px) for the nearest
   * column that has a ledge top between minY and maxY. Returns its y.
   */
  private findLedge(x: number, dir: 1 | -1, minY: number, maxY: number, reach: number): number | null {
    const rMin = Math.ceil(minY / TILE);
    const rMax = Math.floor(maxY / TILE);
    for (let dx = 1; dx <= reach + TILE; dx += TILE) {
      const col = Math.floor((x + dir * dx) / TILE);
      for (let r = rMin; r <= rMax; r++) {
        if (this.solid.has(r * COLS + col) && !this.solid.has((r - 1) * COLS + col)) return r * TILE;
      }
    }
    return null;
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.add
      .text(480, 240, 'Läpi!', { fontSize: '64px', color: '#3b2410', fontStyle: 'bold' })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(100);
    this.time.delayedCall(2000, () => this.scene.restart());
  }
}
