export type Slot = 'hat' | 'face' | 'pack';

export interface Item {
  id: string;
  slot: Slot;
  name: string;
  /** Price in coins. */
  price: number;
}

/** What the dog wears: at most one item per slot. */
export type Outfit = Partial<Record<Slot, string>>;

export const SLOT_LABELS: Record<Slot, string> = { hat: 'Päähine', face: 'Kasvot', pack: 'Reppu' };

export const ITEMS: Item[] = [
  { id: 'cap', slot: 'hat', name: 'Lippis', price: 20 },
  { id: 'party', slot: 'hat', name: 'Juhlahattu', price: 30 },
  { id: 'tophat', slot: 'hat', name: 'Silinteri', price: 45 },
  { id: 'crown', slot: 'hat', name: 'Kruunu', price: 120 },
  { id: 'specs', slot: 'face', name: 'Silmälasit', price: 25 },
  { id: 'sunglasses', slot: 'face', name: 'Aurinkolasit', price: 30 },
  { id: 'pack-blue', slot: 'pack', name: 'Sininen', price: 35 },
  { id: 'pack-yellow', slot: 'pack', name: 'Keltainen', price: 35 },
  { id: 'pack-pink', slot: 'pack', name: 'Pinkki', price: 35 },
];

export function findItem(id: string | undefined): Item | undefined {
  return ITEMS.find((item) => item.id === id);
}
