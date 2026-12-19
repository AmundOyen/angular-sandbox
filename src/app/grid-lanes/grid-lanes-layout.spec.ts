import { laneGeometry, parseSpan, placeInLanes, supportsGridLanes } from './grid-lanes-layout';

describe('grid lanes layout', () => {
  describe('laneGeometry', () => {
    it('fits as many lanes as are at least the minimum width', () => {
      expect(laneGeometry(650, 10, { count: null, minWidth: 200 })).toEqual({
        count: 3,
        width: 210,
      });
      expect(laneGeometry(619, 10, { count: null, minWidth: 200 }).count).toBe(2);
      expect(laneGeometry(620, 10, { count: null, minWidth: 200 }).count).toBe(3);
    });

    it('has one lane, as wide as the host, when the host is narrower than the minimum', () => {
      expect(laneGeometry(120, 10, { count: null, minWidth: 200 })).toEqual({
        count: 1,
        width: 120,
      });
    });

    it('has the given number of lanes', () => {
      expect(laneGeometry(320, 10, { count: 4, minWidth: 200 })).toEqual({ count: 4, width: 72.5 });
    });
  });

  describe('placeInLanes', () => {
    const lanes = { count: 3, width: 100 };
    const gaps = { column: 10, row: 10 };
    const items = [100, 50, 80, 30, 40].map((height) => ({ height, span: 1 }));

    it('puts each item where it ends up highest', () => {
      const { placements, height } = placeInLanes(items, lanes, gaps, 0);

      expect(placements.map(({ lane, y }) => [lane, y])).toEqual([
        [0, 0],
        [1, 0],
        [2, 0],
        [1, 60],
        [2, 90],
      ]);
      expect(placements.map(({ x }) => x)).toEqual([0, 110, 220, 110, 220]);
      expect(height).toBe(130);
    });

    it('takes the first lane within the tolerance after the item before', () => {
      // All three lanes are within 20 of the highest; the item before is in the second lane.
      expect(placeInLanes(items, lanes, gaps, 20).placements[4]).toMatchObject({ lane: 2, y: 90 });
      // Then the first two lanes are within 25 of the highest; after the third, it starts over.
      const after = placeInLanes([...items, { height: 10, span: 1 }], lanes, gaps, 25);
      expect(after.placements[5]).toMatchObject({ lane: 0, y: 110 });
    });

    it('places an item that spans lanes below the lowest of them', () => {
      const { placements, height } = placeInLanes(
        [
          { height: 50, span: 1 },
          { height: 100, span: 1 },
          { height: 30, span: 2 },
        ],
        { count: 2, width: 100 },
        gaps,
        0,
      );

      expect(placements[2]).toEqual({ lane: 0, span: 2, x: 0, y: 110, width: 210 });
      expect(height).toBe(140);
    });

    it('spans no more lanes than there are', () => {
      const { placements } = placeInLanes([{ height: 10, span: 5 }], lanes, gaps, 0);

      expect(placements[0]).toMatchObject({ span: 3, width: 320 });
    });

    it('is empty without items', () => {
      expect(placeInLanes([], lanes, gaps, 0)).toEqual({ placements: [], height: 0 });
    });
  });

  it('reads the span from grid-column values', () => {
    expect(parseSpan('auto', 'span 2')).toBe(2);
    expect(parseSpan('span 3', 'auto')).toBe(3);
    expect(parseSpan('2 span', undefined)).toBe(2);
    expect(parseSpan('auto', 'auto')).toBe(1);
    expect(parseSpan('')).toBe(1);
  });

  it('asks the browser whether it supports grid lanes', () => {
    const supports = vi.spyOn(CSS, 'supports').mockReturnValue(true);

    expect(supportsGridLanes()).toBe(true);
    expect(supports).toHaveBeenCalledWith('display', 'grid-lanes');
    supports.mockRestore();
  });
});
