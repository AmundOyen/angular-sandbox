import { GridLanesMode } from '../../grid-lanes';

/** What an item in the playground is made of. */
export type PlaygroundItemKind = 'box' | 'text' | 'card' | 'picture';

export interface PlaygroundItem {
  /** Tells the items apart; stays the same when they are shuffled. */
  id: number;
  kind: PlaygroundItemKind;
  /** How many lanes it spans. */
  span: number;
  /** How high a box is, in pixels. */
  height: number;
  /** How high a picture is, as a percentage of its width. */
  aspect: number;
  /** Which sample text a text or card shows, from 1 (shortest) to `SAMPLE_COUNT`. */
  sample: number;
  /** The hue of its colour, in degrees. */
  hue: number;
}

/** `fill`: as many lanes as fit `minWidth`; `count`: exactly `count` lanes. */
export type LaneSizing = 'fill' | 'count';

export interface PlaygroundSettings {
  mode: GridLanesMode;
  sizing: LaneSizing;
  /** The narrowest a lane can be, in pixels. */
  minWidth: number;
  count: number;
  /** In pixels. */
  gap: number;
  /** In pixels. */
  rowGap: number;
  /** In pixels. */
  tolerance: number;
  /** How wide the preview is, as a percentage of the room there is. */
  width: number;
}

export interface Playground {
  settings: PlaygroundSettings;
  items: PlaygroundItem[];
}

/** Texts of different lengths for text items and cards, shortest first. */
export const SAMPLES: readonly string[] = [
  'Measure twice, cut once.',
  'Plane with the grain, and the surface comes out smooth and shiny.',
  "A sharp chisel is a safe chisel: it goes where you guide it, and doesn't need to be forced.",
  "Let new boards rest in the workshop for a week or two before you work them, so they settle to its humidity and don't warp after they are cut.",
  'Dovetails hold a drawer together even without glue: the tails lock into the pins, and the harder you pull the front, the tighter they hold. Mark them with a knife and a sliding bevel, and saw on the waste side of the line.',
  "Oil brings out the grain of the wood and is easy to repair: rub a thin coat into the wood with a cloth, wait a quarter of an hour, and wipe off what hasn't soaked in. Let it dry overnight, rub it lightly with fine steel wool, and give it another coat. Three or four coats give a finish that is warm to the touch and protects against water and dirt.",
];
export const SAMPLE_COUNT = SAMPLES.length;
export const MAX_ITEMS = 60;
export const MAX_SPAN = 4;
export const ITEM_KINDS: readonly PlaygroundItemKind[] = ['box', 'text', 'card', 'picture'];

/** The range of each slider. */
export const LIMITS = {
  minWidth: { min: 80, max: 480, step: 10 },
  count: { min: 1, max: 8, step: 1 },
  gap: { min: 0, max: 64, step: 2 },
  tolerance: { min: 0, max: 200, step: 4 },
  width: { min: 20, max: 100, step: 1 },
  span: { min: 1, max: MAX_SPAN, step: 1 },
  height: { min: 40, max: 480, step: 10 },
  aspect: { min: 40, max: 200, step: 5 },
  sample: { min: 1, max: SAMPLE_COUNT, step: 1 },
} as const;

export const DEFAULT_SETTINGS: PlaygroundSettings = {
  mode: 'auto',
  sizing: 'fill',
  minWidth: 200,
  count: 3,
  gap: 16,
  rowGap: 16,
  tolerance: 16,
  width: 100,
};

const item = (
  id: number,
  kind: PlaygroundItemKind,
  values: Partial<Omit<PlaygroundItem, 'id' | 'kind'>> = {},
): PlaygroundItem => ({
  id,
  kind,
  span: 1,
  height: 160,
  aspect: 75,
  sample: 3,
  hue: (id * 47) % 360,
  ...values,
});

/** A mix of items to start with. */
export const DEFAULT_ITEMS: readonly PlaygroundItem[] = [
  item(1, 'picture', { aspect: 130 }),
  item(2, 'text', { sample: 2 }),
  item(3, 'box', { height: 220 }),
  item(4, 'card', { sample: 5 }),
  item(5, 'picture', { aspect: 60, span: 2 }),
  item(6, 'box', { height: 100 }),
  item(7, 'text', { sample: 6 }),
  item(8, 'card', { sample: 1 }),
  item(9, 'picture', { aspect: 100 }),
  item(10, 'box', { height: 300 }),
  item(11, 'text', { sample: 4 }),
  item(12, 'card', { sample: 3 }),
];

export const defaultPlayground = (): Playground => ({
  settings: { ...DEFAULT_SETTINGS },
  items: DEFAULT_ITEMS.map((entry) => ({ ...entry })),
});

/** A whole number from `min` to `max`, in steps of `step`. */
const pick = (
  random: () => number,
  { min, max, step }: { min: number; max: number; step: number },
) => min + Math.floor(random() * (Math.floor((max - min) / step) + 1)) * step;

/** A new item of a random kind and size, numbered after the highest of `items`. */
export function createItem(
  items: readonly PlaygroundItem[],
  random: () => number = Math.random,
): PlaygroundItem {
  return {
    id: Math.max(0, ...items.map((item) => item.id)) + 1,
    kind: ITEM_KINDS[Math.floor(random() * ITEM_KINDS.length)],
    // Mostly one lane, now and then two.
    span: random() < 0.15 ? 2 : 1,
    height: pick(random, { min: 60, max: 320, step: 10 }),
    aspect: pick(random, LIMITS.aspect),
    sample: pick(random, LIMITS.sample),
    hue: Math.floor(random() * 360),
  };
}

/** `items` in a random order (Fisher–Yates). */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
