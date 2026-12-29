import Phaser from 'phaser';
import { audio } from '../audio/AudioEngine';
import { Scenery } from '../entities/Scenery';
import { LEVEL_COUNT } from '../levels/levelParams';
import { highestUnlocked, loadLevelStars } from '../storage';
import { addPillButton } from '../ui';

const COLUMNS = 5;
const ROWS = 4;
const PER_PAGE = COLUMNS * ROWS;
const PAGES = Math.ceil(LEVEL_COUNT / PER_PAGE);
const CELL_W = 124;
const CELL_H = 76;
const STROKE = { stroke: '#ffffff', strokeThickness: 5 };

/** Grid of the levels; cleared ones show their stars, later ones are locked. */
export class LevelSelectScene extends Phaser.Scene {
  private scenery!: Scenery;
  private elapsed = 0;
  private page = 0;
  private stars: number[] = [];
  private unlocked = 1;
  private cells: Phaser.GameObjects.Text[] = [];
  private centred: Phaser.GameObjects.GameObject[] = [];
  private pageLabel!: Phaser.GameObjects.Text;
  private back!: Phaser.GameObjects.Text;
  private leaving = false;

  constructor() {
    super('Levels');
  }

  create(): void {
    this.elapsed = 0;
    this.leaving = false;
    this.cells = [];
    this.centred = [];
    this.stars = loadLevelStars(LEVEL_COUNT);
    this.unlocked = highestUnlocked(this.stars);
    this.page = Math.floor((this.unlocked - 1) / PER_PAGE);

    this.scenery = new Scenery(this);
    this.centred.push(
      this.add.text(0, 40, 'Valitse kenttä', { fontSize: '44px', color: '#2b1a0a', fontStyle: 'bold', ...STROKE }).setOrigin(0.5).setDepth(50),
    );

    this.back = addPillButton(this, 0, 36, 'Takaisin', () => this.leave());
    this.pageLabel = this.add.text(0, 446, '', { fontSize: '26px', color: '#2b1a0a', fontStyle: 'bold', ...STROKE }).setOrigin(0.5).setDepth(50);
    this.centred.push(this.pageLabel);

    this.centred.push(addPillButton(this, 0, 446, '\u25C0', () => this.turn(-1)));
    this.centred.push(addPillButton(this, 0, 446, '\u25B6', () => this.turn(1)));

    this.layoutCells();
    this.layout();
    this.scale.on('resize', this.layout, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.layout, this));

    const kb = this.input.keyboard!;
    const keys = [kb.addKey('ESC'), kb.addKey('LEFT'), kb.addKey('RIGHT')];
    keys[0].on('down', () => this.leave());
    keys[1].on('down', () => this.turn(-1));
    keys[2].on('down', () => this.turn(1));
    this.events.once('shutdown', () => keys.forEach((key) => key.removeAllListeners()));
    audio.playMusic();
  }

  update(_time: number, delta: number): void {
    const dt = Math.min(delta, 50) / 1000;
    this.elapsed += dt;
    this.scenery.scroll(dt, 80);
    this.scenery.setTime(this.elapsed);
  }

  private turn(direction: number): void {
    const page = Phaser.Math.Clamp(this.page + direction, 0, PAGES - 1);
    if (page === this.page) return;
    this.page = page;
    this.layoutCells();
    this.layout();
  }

  private leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start('Menu');
  }

  private play(level: number): void {
    if (this.leaving || level > this.unlocked) return;
    this.leaving = true;
    this.scene.start('Game', { mode: 'level', level });
  }

  /** Rebuilds the buttons of the current page. */
  private layoutCells(): void {
    for (const cell of this.cells) cell.destroy();
    this.cells = [];
    const first = this.page * PER_PAGE + 1;
    const last = Math.min(LEVEL_COUNT, first + PER_PAGE - 1);
    for (let level = first; level <= last; level++) {
      const open = level <= this.unlocked;
      const rating = this.stars[level - 1];
      const label = open ? `${level}\n${'\u2605'.repeat(rating)}${'\u2606'.repeat(3 - rating)}` : `${level}\n\u2014`;
      const cell = this.add
        .text(0, 0, label, {
          fontSize: '22px',
          color: '#ffffff',
          fontStyle: 'bold',
          align: 'center',
          backgroundColor: !open ? '#8a8a8a' : rating > 0 ? '#3d8c40' : '#d98a1f',
          fixedWidth: CELL_W - 12,
          fixedHeight: CELL_H - 12,
          padding: { y: 6 },
        })
        .setOrigin(0.5)
        .setDepth(50);
      if (open) {
        cell.setInteractive({ useHandCursor: true });
        cell.on('pointerup', () => this.play(level));
      }
      cell.setData('slot', level - first);
      this.cells.push(cell);
    }
    this.pageLabel.setText(`Kentät ${first}\u2013${last}`);
  }

  private layout(): void {
    this.scenery.resize();
    const cx = this.scale.width / 2;
    for (const cell of this.cells) {
      const slot = cell.getData('slot') as number;
      const col = slot % COLUMNS;
      const row = Math.floor(slot / COLUMNS);
      cell.setPosition(cx + (col - (COLUMNS - 1) / 2) * CELL_W, 130 + row * CELL_H);
    }
    // Title and page label in the middle, the arrows on either side of the label.
    const [title, label, prev, next] = this.centred as Phaser.GameObjects.Text[];
    title.setX(cx);
    label.setX(cx);
    prev.setX(cx - 170);
    next.setX(cx + 170);
    this.back.setX(16 + this.back.width / 2);
  }
}
