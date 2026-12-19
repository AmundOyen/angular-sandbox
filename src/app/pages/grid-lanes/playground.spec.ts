import { DEFAULT_ITEMS, LIMITS, createItem, shuffle } from './playground';

/** Returns `values` in turn. */
const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

describe('playground items', () => {
  it('numbers a new item after the highest number', () => {
    expect(createItem(DEFAULT_ITEMS).id).toBe(13);
    expect(createItem([]).id).toBe(1);
  });

  it('makes items of every kind and size within the sliders', () => {
    expect(createItem([], sequence(0))).toEqual({
      id: 1,
      kind: 'box',
      span: 2,
      height: 60,
      aspect: LIMITS.aspect.min,
      sample: 1,
      hue: 0,
    });
    expect(createItem([], sequence(0.999))).toEqual({
      id: 1,
      kind: 'picture',
      span: 1,
      height: 320,
      aspect: LIMITS.aspect.max,
      sample: LIMITS.sample.max,
      hue: 359,
    });
  });

  it('shuffles without losing or changing items', () => {
    const items = [1, 2, 3, 4];

    expect(shuffle(items, sequence(0))).toEqual([2, 3, 4, 1]);
    expect(shuffle(items, sequence(0.999))).toEqual([1, 2, 3, 4]);
    expect(items).toEqual([1, 2, 3, 4]);
  });
});
