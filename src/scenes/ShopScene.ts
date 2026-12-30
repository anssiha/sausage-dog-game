import Phaser from 'phaser';
import { audio } from '../audio/AudioEngine';
import { FlyingDog } from '../entities/FlyingDog';
import { Scenery } from '../entities/Scenery';
import { Item, ITEMS, Outfit, SLOT_LABELS, Slot } from '../outfit';
import { loadShop, saveShop, ShopState } from '../storage';
import { addPillButton, showNote } from '../ui';

const STROKE = { stroke: '#ffffff', strokeThickness: 5 };
const SLOTS: Slot[] = ['hat', 'face', 'pack'];
const ROW_Y: Record<Slot, number> = { hat: 250, face: 316, pack: 382 };
const CELL_W = 146;
const CELL_H = 56;
const STEP = 152;

/** The shop: spend coins on hats, glasses and backpack colours and try them on the dog. */
export class ShopScene extends Phaser.Scene {
  private scenery!: Scenery;
  private dog!: FlyingDog;
  private state!: ShopState;
  /** An unowned item being tried on, not yet bought. */
  private selected?: Item;
  private elapsed = 0;
  private leaving = false;
  private cells: { item: Item; text: Phaser.GameObjects.Text; dx: number }[] = [];
  private labels: { text: Phaser.GameObjects.Text; slot: Slot }[] = [];
  private title!: Phaser.GameObjects.Text;
  private coinText!: Phaser.GameObjects.Text;
  private back!: Phaser.GameObjects.Text;
  private action!: Phaser.GameObjects.Text;

  constructor() {
    super('Shop');
  }

  create(): void {
    this.elapsed = 0;
    this.leaving = false;
    this.selected = undefined;
    this.cells = [];
    this.labels = [];
    this.state = loadShop();

    this.scenery = new Scenery(this);
    this.dog = new FlyingDog(this, 400, 140);
    this.title = this.add.text(0, 40, 'Kauppa', { fontSize: '44px', color: '#2b1a0a', fontStyle: 'bold', ...STROKE }).setOrigin(0.5).setDepth(50);
    this.coinText = this.add.text(0, 36, '', { fontSize: '26px', color: '#2b1a0a', fontStyle: 'bold', ...STROKE }).setOrigin(1, 0.5).setDepth(50);
    this.back = addPillButton(this, 0, 36, 'Takaisin', () => this.leave());

    for (const slot of SLOTS) {
      const label = this.add.text(0, ROW_Y[slot], SLOT_LABELS[slot], { fontSize: '24px', color: '#2b1a0a', fontStyle: 'bold', ...STROKE }).setOrigin(0.5).setDepth(50);
      this.labels.push({ text: label, slot });
      ITEMS.filter((item) => item.slot === slot).forEach((item, k) => {
        const text = this.add
          .text(0, ROW_Y[slot], '', { fontSize: '18px', color: '#ffffff', fontStyle: 'bold', align: 'center', fixedWidth: CELL_W, fixedHeight: CELL_H, padding: { y: 7 } })
          .setOrigin(0.5)
          .setDepth(50)
          .setInteractive({ useHandCursor: true });
        text.on('pointerup', () => this.tap(item));
        this.cells.push({ item, text, dx: -228 + k * STEP });
      });
    }

    this.action = addPillButton(this, 0, 478, '', () => this.buy());
    this.refresh();
    this.layout();
    this.scale.on('resize', this.layout, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.layout, this));

    const esc = this.input.keyboard!.addKey('ESC');
    esc.on('down', () => this.leave());
    this.events.once('shutdown', () => esc.removeAllListeners());
    audio.playMusic();
  }

  update(_time: number, delta: number): void {
    const dt = Math.min(delta, 50) / 1000;
    this.elapsed += dt;
    this.scenery.scroll(dt, 80);
    this.scenery.setTime(this.elapsed);
    const cx = this.scale.width / 2;
    this.dog.maxX = cx + 200;
    this.dog.update(dt, { x: 0, y: 0, target: { x: cx + 50 + Math.sin(this.elapsed * 0.9) * 30, y: 140 + Math.sin(this.elapsed * 1.7) * 12 } });
  }

  private owns(item: Item): boolean {
    return this.state.owned.includes(item.id);
  }

  private leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start('Menu');
  }

  private tap(item: Item): void {
    if (this.owns(item)) {
      // Owned items are put on or taken off straight away.
      this.state.outfit[item.slot] = this.state.outfit[item.slot] === item.id ? undefined : item.id;
      this.selected = undefined;
      saveShop(this.state);
    } else {
      this.selected = this.selected?.id === item.id ? undefined : item;
    }
    this.refresh();
  }

  private buy(): void {
    const item = this.selected;
    if (!this.action.visible || !item) return;
    if (this.state.coins < item.price) {
      showNote(this, this.scale.width / 2, 440, 'Kolikot eivät riitä vielä');
      return;
    }
    this.state.coins -= item.price;
    this.state.owned.push(item.id);
    this.state.outfit[item.slot] = item.id;
    this.selected = undefined;
    saveShop(this.state);
    audio.golden();
    showNote(this, this.scale.width / 2, 440, `${item.name}: ostettu!`);
    this.refresh();
  }

  /** The outfit the dog shows: what is worn, plus the item being tried on. */
  private previewOutfit(): Outfit {
    const outfit: Outfit = { ...this.state.outfit };
    if (this.selected) outfit[this.selected.slot] = this.selected.id;
    return outfit;
  }

  private refresh(): void {
    this.coinText.setText(`Kolikot: ${this.state.coins}`);
    for (const { item, text } of this.cells) {
      const worn = this.state.outfit[item.slot] === item.id;
      const owned = this.owns(item);
      const trying = this.selected?.id === item.id;
      text.setText(`${item.name}\n${worn ? 'Päällä' : owned ? 'Omistat' : `${item.price} kolikkoa`}`);
      text.setBackgroundColor(worn ? '#1f6b2a' : owned ? '#3d8c40' : trying ? '#2f6fd6' : '#d98a1f');
    }
    const item = this.selected;
    this.action.setVisible(item !== undefined);
    if (item) this.action.setText(this.state.coins >= item.price ? `Osta: ${item.name} (${item.price})` : `Tarvitset ${item.price - this.state.coins} kolikkoa lisää`);
    this.dog.setOutfit(this.previewOutfit());
  }

  private layout(): void {
    this.scenery.resize();
    const cx = this.scale.width / 2;
    this.title.setX(cx);
    this.coinText.setX(this.scale.width - 16);
    this.back.setX(16 + this.back.width / 2);
    this.action.setX(cx);
    for (const { text } of this.labels) text.setX(cx - 350);
    for (const { text, dx } of this.cells) text.setX(cx + dx);
  }
}
