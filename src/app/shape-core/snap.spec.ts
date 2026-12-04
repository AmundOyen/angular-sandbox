import { AREA_LINES, mergeTargets, rectLines, snapPoint, snapRect, snapTolerance } from './snap';

const rect = { x: 10, y: 20, width: 40, height: 20 };

describe('snap', () => {
  it("lists a rectangle's edges and centre lines", () => {
    expect(rectLines(rect)).toEqual({ xs: [10, 30, 50], ys: [20, 30, 40] });
  });

  it('merges sets of lines, skipping missing ones', () => {
    expect(mergeTargets(AREA_LINES, null, { xs: [7], ys: [] })).toEqual({
      xs: [0, 50, 100, 7],
      ys: [0, 50, 100],
    });
  });

  it('turns the snap distance in screen pixels into percent of an area', () => {
    expect(snapTolerance({ width: 800, height: 400 })).toEqual({ x: 1, y: 2 });
    expect(snapTolerance({ width: 0, height: 0 })).toEqual({ x: 0, y: 0 });
  });

  it('snaps a point to the nearest line on each axis', () => {
    expect(snapPoint({ x: 49, y: 31 }, AREA_LINES, { x: 2, y: 2 })).toEqual({
      point: { x: 50, y: 31 },
      guideX: 50,
      guideY: null,
    });
  });

  it('lines up the nearest of a rectangle’s edges and centre with a line', () => {
    // The right edge (50) is 2 from 52; the centre (30) is 3 from 33.
    const targets = { xs: [33, 52], ys: [41] };
    expect(snapRect(rect, targets, { x: 4, y: 4 })).toEqual({
      dx: 2,
      dy: 1,
      guideX: 52,
      guideY: 41,
    });
  });

  it('leaves a rectangle where it is when nothing is close enough', () => {
    expect(snapRect(rect, { xs: [60], ys: [90] }, { x: 4, y: 4 })).toEqual({
      dx: 0,
      dy: 0,
      guideX: null,
      guideY: null,
    });
  });
});
