import Phaser from 'phaser';
import { audio } from '../audio/AudioEngine';
import { HEIGHT } from '../config';
import { FlyingDog } from '../entities/FlyingDog';
import { Scenery } from '../entities/Scenery';
import { describeShareResult, shareScore } from '../share';
import { ControlMode, loadControlMode, loadHighScore, loadShop, saveControlMode } from '../storage';
import { addPillButton, controlLabel, isTouchDevice, showNote } from '../ui';

const STROKE = { stroke: '#ffffff', strokeThickness: 5 };
/** Ignore input for this long, so a stray tap does not start the game. */
const INPUT_DELAY_MS = 250;

const HELP_LINES = [
  'Lennä: nuolet tai WASD, tai vedä sormella',
  'Kerää makkaroita: koira kasvaa!',
  'Väistä kissoja, lintuja, lokkeja ja isoja koiria',
  '\u2665 antaa lisäelämän   P tai Esc = tauko',
];

/** Title screen with the controls. */
export class MenuScene extends Phaser.Scene {
  private scenery!: Scenery;
  private dog!: FlyingDog;
  private centred: Phaser.GameObjects.Text[] = [];
  private levelsButton!: Phaser.GameObjects.Text;
  private endlessButton!: Phaser.GameObjects.Text;
  private shopButton!: Phaser.GameObjects.Text;
  private best?: Phaser.GameObjects.Text;
  private shareButton?: Phaser.GameObjects.Text;
  private controlButton?: Phaser.GameObjects.Text;
  private elapsed = 0;
  private starting = false;

  constructor() {
    super('Menu');
  }

  create(): void {
    this.elapsed = 0;
    this.starting = false;
    this.centred = [];
    this.best = undefined;
    this.shareButton = undefined;
    this.controlButton = undefined;

    this.scenery = new Scenery(this);
    this.dog = new FlyingDog(this, 300, 250);

    const text = (y: number, content: string, size: number, bold = false): Phaser.GameObjects.Text => {
      const t = this.add
        .text(0, y, content, { fontSize: `${size}px`, color: '#2b1a0a', fontStyle: bold ? 'bold' : 'normal', align: 'center', ...STROKE })
        .setOrigin(0.5)
        .setDepth(50);
      this.centred.push(t);
      return t;
    };

    text(64, 'Makkarakoira', 68, true);
    HELP_LINES.forEach((line, i) => text(318 + i * 30, line, 22));
    const best = loadHighScore();
    if (best > 0) {
      // Placed by layout(): the record on the left, the share button beside it.
      this.best = text(446, `Loputon peli, ennätys: ${best}`, 24, true);
      this.centred.pop();
      this.shareButton = addPillButton(this, 0, 446, 'Jaa ennätys', () => {
        void shareScore(best, true).then((result) => {
          const note = describeShareResult(result);
          if (note) showNote(this, this.scale.width / 2, 408, note);
        });
      });
    }
    // The buttons start on release, so the tap that ends a game cannot start another.
    this.levelsButton = addPillButton(this, 0, 496, 'Kentät 1\u2013100', () => this.start('Levels'));
    this.endlessButton = addPillButton(this, 0, 496, 'Loputon peli', () => this.start('Game', { mode: 'endless' }));
    this.shopButton = addPillButton(this, 0, 496, 'Kauppa', () => this.start('Shop'));
    this.add
      .text(16, 36, `Kolikot: ${loadShop().coins}`, { fontSize: '24px', color: '#2b1a0a', fontStyle: 'bold', ...STROKE })
      .setOrigin(0, 0.5)
      .setDepth(50);

    // Touch devices can choose between the joystick and flying straight to the finger.
    if (isTouchDevice()) {
      let mode: ControlMode = loadControlMode();
      this.controlButton = addPillButton(this, 0, 36, controlLabel(mode), () => {
        mode = mode === 'stick' ? 'direct' : 'stick';
        saveControlMode(mode);
        this.controlButton?.setText(controlLabel(mode));
        this.layout();
      });
    }

    this.layout();
    this.scale.on('resize', this.layout, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.layout, this));

    const kb = this.input.keyboard!;
    const startKeys = [kb.addKey('SPACE'), kb.addKey('ENTER')];
    // Space or Enter opens the level list.
    for (const key of startKeys) key.on('down', () => this.start('Levels'));
    // Keys are shared between scenes, so remove the listeners when leaving.
    this.events.once('shutdown', () => startKeys.forEach((key) => key.removeAllListeners()));

    audio.playMusic();
  }

  update(_time: number, delta: number): void {
    const dt = Math.min(delta, 50) / 1000;
    this.elapsed += dt;
    this.scenery.scroll(dt, 120);
    this.scenery.setTime(this.elapsed);

    // The dog hovers and bobs around the middle of the screen.
    const cx = this.scale.width / 2;
    this.dog.maxX = cx + 200;
    this.dog.update(dt, {
      x: 0,
      y: 0,
      target: { x: cx + 40 + Math.sin(this.elapsed * 0.9) * 50, y: 215 + Math.sin(this.elapsed * 1.7) * 30 },
    });
  }

  private layout(): void {
    this.scenery.resize();
    const cx = this.scale.width / 2;
    for (const t of this.centred) t.setX(cx);
    this.best?.setX(this.shareButton ? cx - 110 : cx);
    this.shareButton?.setX(cx + 120);
    // The three buttons side by side, centred as a group.
    const buttons = [this.levelsButton, this.endlessButton, this.shopButton];
    const gap = 20;
    let x = cx - (buttons.reduce((sum, b) => sum + b.width, 0) + gap * (buttons.length - 1)) / 2;
    for (const b of buttons) {
      b.setX(x + b.width / 2);
      x += b.width + gap;
    }
    // Top right corner; the button's width changes with its label.
    if (this.controlButton) this.controlButton.setX(this.scale.width - 16 - this.controlButton.width / 2);
  }

  private start(scene: 'Levels' | 'Game' | 'Shop', data?: object): void {
    if (this.starting || this.elapsed * 1000 < INPUT_DELAY_MS) return;
    this.starting = true;
    this.scene.start(scene, data);
  }
}
