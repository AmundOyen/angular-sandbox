import {
  addNode,
  canDeleteNode,
  clipPath,
  closePath,
  cssShape,
  defaultRadius,
  deleteNode,
  EMPTY_PATH,
  FreePath,
  insertNode,
  moveHandle,
  moveNode,
  nearestT,
  nodeType,
  outline,
  pathBounds,
  pathFromEllipse,
  pathFromRect,
  pullHandles,
  radiusHandle,
  segments,
  setMirrored,
  setRadius,
  setSmooth,
  snapTargets,
  svgPathData,
  translatePath,
} from './free-path';
import { snapPoint } from './snap';

/** A closed triangle with sharp corners. */
function triangle(): FreePath {
  return closePath(
    [
      { x: 10, y: 10 },
      { x: 90, y: 10 },
      { x: 50, y: 90 },
    ].reduce(addNode, EMPTY_PATH),
  );
}

describe('free-path', () => {
  describe('building a shape', () => {
    it('adds sharp nodes inside the image and closes once there are three', () => {
      let path = addNode(EMPTY_PATH, { x: -5, y: 120 });
      expect(path.nodes[0]).toMatchObject({ x: 0, y: 100, smooth: false });
      path = addNode(path, { x: 50, y: 50 });
      expect(closePath(path).closed).toBe(false);
      path = addNode(path, { x: 80, y: 20 });
      expect(closePath(path).closed).toBe(true);
    });

    it('starts from a rectangle with four sharp corners', () => {
      const path = pathFromRect({ x: 10, y: 20, width: 30, height: 40 });
      expect(path.closed).toBe(true);
      expect(path.nodes.map((n) => [n.x, n.y, n.smooth])).toEqual([
        [10, 20, false],
        [40, 20, false],
        [40, 60, false],
        [10, 60, false],
      ]);
    });

    it('starts from an ellipse with four smooth, mirrored nodes', () => {
      const path = pathFromEllipse({ x: 0, y: 0, width: 100, height: 50 });
      expect(path.nodes.map((n) => [n.x, n.y])).toEqual([
        [50, 0],
        [100, 25],
        [50, 50],
        [0, 25],
      ]);
      expect(path.nodes.every((n) => n.smooth && n.mirrored)).toBe(true);
      expect(pathBounds(path)).toEqual({ x: 0, y: 0, width: 100, height: 50 });
    });
  });

  describe('output', () => {
    it('draws lines between sharp nodes and closes the path', () => {
      expect(svgPathData(triangle())).toBe('M10 10 L90 10 L50 90 Z');
      expect(cssShape(triangle())).toBe(
        'shape(from 10% 10%, line to 90% 10%, line to 50% 90%, close)',
      );
    });

    it('leaves an open path open in SVG, but always closes the CSS shape', () => {
      const open = { ...triangle(), closed: false };
      expect(svgPathData(open)).toBe('M10 10 L90 10 L50 90');
      expect(segments(open)).toHaveLength(2);
      expect(cssShape(open)).toContain('close)');
    });

    it('draws curves next to smooth nodes', () => {
      const path = setSmooth(triangle(), 1, true);
      expect(segments(path).map((s) => s.curved)).toEqual([true, true, false]);
      expect(cssShape(path)).toMatch(/^shape\(from 10% 10%, curve to 90% 10% with 10% 10% \/ /);
    });

    it('maps the CSS shape into a frame for cropping', () => {
      expect(cssShape(triangle(), { x: 10, y: 10, width: 80, height: 80 })).toBe(
        'shape(from 0% 0%, line to 100% 0%, line to 50% 100%, close)',
      );
    });

    it('writes SVG path data in pixels of the area for a pixel viewBox', () => {
      expect(svgPathData(triangle(), true, { width: 800, height: 400 }, 'pixels')).toBe(
        'M80 40 L720 40 L400 360 Z',
      );
    });
  });

  describe('pathBounds', () => {
    it('includes curves that bulge past the nodes', () => {
      // Pulling the top node's handles up bends the top edge above y = 10.
      const path = moveHandle(setSmooth(triangle(), 0, true), 0, 'out', { x: 30, y: 0 });
      const bounds = pathBounds(path)!;
      expect(bounds.y).toBeLessThan(10);
      expect(bounds.y).toBeGreaterThan(0);
    });

    it('stays inside the image', () => {
      const path = moveHandle(setSmooth(triangle(), 0, true), 0, 'out', { x: 30, y: -60 });
      expect(pathBounds(path)!.y).toBe(0);
    });
  });

  describe('editing nodes', () => {
    it('moves a node with its handles, inside the image', () => {
      const path = setSmooth(triangle(), 0, true);
      const moved = moveNode(path, 0, { x: -10, y: 30 });
      expect(moved.nodes[0]).toMatchObject({ x: 0, y: 30 });
      expect(moved.nodes[0].handleOut).toEqual(path.nodes[0].handleOut);
    });

    it('moves the whole shape only as far as it stays inside the image', () => {
      const moved = translatePath(triangle(), 50, -5);
      expect(moved.nodes.map((n) => [n.x, n.y])).toEqual([
        [20, 5],
        [100, 5],
        [60, 85],
      ]);
    });

    it('makes a node smooth with handles along the line between its neighbours', () => {
      // Node 2 sits at (50, 90) between (90, 10) and (10, 10): its tangent is horizontal.
      const node = setSmooth(triangle(), 2, true).nodes[2];
      expect(node.smooth).toBe(true);
      expect(node.handleOut.y).toBeCloseTo(0);
      expect(node.handleIn.y).toBeCloseTo(0);
      expect(node.handleOut.x).toBeLessThan(0);
      expect(node.handleIn.x).toBeCloseTo(-node.handleOut.x);
    });

    it('makes a node sharp by removing its handles', () => {
      const node = setSmooth(setSmooth(triangle(), 0, true), 0, false).nodes[0];
      expect(node).toMatchObject({
        smooth: false,
        handleIn: { x: 0, y: 0 },
        handleOut: { x: 0, y: 0 },
      });
    });

    it('mirrors the other handle of a mirrored node', () => {
      const path = moveHandle(setSmooth(triangle(), 0, true), 0, 'out', { x: 20, y: 15 });
      expect(path.nodes[0].handleOut).toEqual({ x: 10, y: 5 });
      expect(path.nodes[0].handleIn).toEqual({ x: -10, y: -5 });
    });

    it('moves handles independently when mirroring is off, and re-mirrors when turned on', () => {
      let path = setMirrored(setSmooth(triangle(), 0, true), 0, false);
      const handleIn = path.nodes[0].handleIn;
      path = moveHandle(path, 0, 'out', { x: 20, y: 15 });
      expect(path.nodes[0].handleIn).toEqual(handleIn);
      path = setMirrored(path, 0, true);
      expect(path.nodes[0].handleIn).toEqual({ x: -10, y: -5 });
    });

    it('ignores handle drags on sharp nodes', () => {
      const path = triangle();
      expect(moveHandle(path, 0, 'out', { x: 50, y: 50 })).toBe(path);
    });

    it('pulls mirrored handles out of a node being placed', () => {
      const path = pullHandles(triangle(), 0, { x: 20, y: 10 });
      expect(path.nodes[0]).toMatchObject({
        smooth: true,
        mirrored: true,
        handleOut: { x: 10, y: 0 },
        handleIn: { x: -10, y: -0 },
      });
    });
  });

  describe('deleting and inserting nodes', () => {
    it('keeps at least three nodes in a closed shape', () => {
      expect(canDeleteNode(triangle())).toBe(false);
      expect(deleteNode(triangle(), 0)).toEqual(triangle());
      const square = pathFromRect({ x: 0, y: 0, width: 10, height: 10 });
      expect(deleteNode(square, 1).nodes.map((n) => [n.x, n.y])).toEqual([
        [0, 0],
        [10, 10],
        [0, 10],
      ]);
    });

    it('deletes any node while drawing', () => {
      const open = { ...triangle(), closed: false };
      expect(deleteNode(open, 0).nodes).toHaveLength(2);
    });

    it('inserts a sharp node on a straight line', () => {
      const path = insertNode(triangle(), 0, 0.25);
      expect(path.nodes.map((n) => [n.x, n.y])).toEqual([
        [10, 10],
        [30, 10],
        [90, 10],
        [50, 90],
      ]);
      expect(path.nodes[1].smooth).toBe(false);
    });

    it('splits a curve without changing its shape', () => {
      const curved = moveHandle(setSmooth(triangle(), 0, true), 0, 'out', { x: 30, y: 0 });
      const before = segments(curved)[0];
      const split = insertNode(curved, 0, 0.5);
      const [first, second] = segments(split);
      expect(first.from).toEqual(before.from);
      expect(second.to).toEqual(before.to);
      expect(split.nodes[1]).toMatchObject({ smooth: true, mirrored: false });
      // The new node is the curve's midpoint: (P0 + 3·P1 + 3·P2 + P3) / 8.
      expect(split.nodes[1].x).toBeCloseTo((10 + 3 * 30 + 3 * 90 + 90) / 8);
      expect(split.nodes[1].y).toBeCloseTo((10 + 0 + 3 * 10 + 10) / 8);
    });

    it('inserts on the closing segment between the last and first node', () => {
      const path = insertNode(triangle(), 2, 0.5);
      expect(path.nodes.map((n) => [n.x, n.y])).toEqual([
        [10, 10],
        [90, 10],
        [50, 90],
        [30, 50],
      ]);
    });

    it('finds the nearest point on a segment', () => {
      const [top] = segments(triangle());
      expect(nearestT(top, { x: 70, y: 0 })).toBeCloseTo(0.75, 3);
    });
  });

  describe('snapping', () => {
    it('snaps to image edges, centre lines and other nodes within the tolerance', () => {
      const targets = snapTargets(triangle(), 2);
      expect(snapPoint({ x: 49, y: 11 }, targets, { x: 2, y: 2 })).toEqual({
        point: { x: 50, y: 10 },
        guideX: 50,
        guideY: 10,
      });
      expect(snapPoint({ x: 47, y: 30 }, targets, { x: 2, y: 2 })).toEqual({
        point: { x: 47, y: 30 },
        guideX: null,
        guideY: null,
      });
    });

    it("doesn't snap a node to itself", () => {
      expect(snapTargets(triangle(), 2).ys).not.toContain(90);
    });
  });
  describe('rounded nodes', () => {
    const size = { width: 100, height: 100 };
    const square = () => pathFromRect({ x: 10, y: 10, width: 80, height: 80 });
    const round = (p: { x: number; y: number }) => [
      Math.round(p.x * 100) / 100,
      Math.round(p.y * 100) / 100,
    ];

    it('switches between sharp, smooth and rounded', () => {
      let path = setRadius(square(), 1, 20);
      expect(nodeType(path.nodes[1])).toBe('rounded');
      path = setSmooth(path, 1, true);
      expect(path.nodes[1]).toMatchObject({ smooth: true, radius: 0 });
      path = setRadius(path, 1, 20);
      expect(path.nodes[1]).toMatchObject({ smooth: false, radius: 20, handleOut: { x: 0, y: 0 } });
      expect(nodeType(setRadius(path, 1, 0).nodes[1])).toBe('sharp');
    });

    it('cuts the corner with a circular arc of the radius', () => {
      // A right angle at (90, 10): the arc leaves the top edge 20 px before the corner and
      // joins the right edge 20 px below it, with controls 4/3·tan(22.5°)·r along the edges.
      const { start, parts } = outline(setRadius(square(), 1, 20), true, size);
      expect(round(start)).toEqual([10, 10]);
      const [top, arc] = parts;
      expect(round(top.to)).toEqual([70, 10]);
      const h = (4 / 3) * Math.tan(Math.PI / 8) * 20;
      expect(round(arc.c1)).toEqual(round({ x: 70 + h, y: 10 }));
      expect(round(arc.c2)).toEqual(round({ x: 90, y: 30 - h }));
      expect(round(arc.to)).toEqual([90, 30]);
    });

    it('measures the radius in pixels, so it stays circular on any image', () => {
      // On a 200 × 100 px image, 10 px is 5 % of the width and 10 % of the height.
      const { parts } = outline(setRadius(square(), 1, 10), true, { width: 200, height: 100 });
      expect(round(parts[1].from)).toEqual([85, 10]);
      expect(round(parts[1].to)).toEqual([90, 20]);
    });

    it('shrinks a radius that would reach past halfway along an edge', () => {
      const { parts } = outline(setRadius(square(), 1, 1000), true, size);
      expect(round(parts[1].from)).toEqual([50, 10]);
      expect(round(parts[1].to)).toEqual([90, 50]);
    });

    it('starts the outline after a rounded first node and ends with its arc', () => {
      const { start, parts } = outline(setRadius(square(), 0, 20), true, size);
      expect(round(start)).toEqual([30, 10]);
      expect(round(parts[parts.length - 1].to)).toEqual([30, 10]);
      expect(svgPathData(setRadius(square(), 0, 20), true, size)).toMatch(/^M30 10 L90 10 /);
    });

    it("doesn't round the ends of an open path", () => {
      const open = { ...setRadius(square(), 0, 20), closed: false };
      expect(round(outline(open, false, size).start)).toEqual([10, 10]);
    });

    it('rounds the corners in the CSS and the bounding box', () => {
      const rounded = [0, 1, 2, 3].reduce((p, i) => setRadius(p, i, 40), square());
      expect(cssShape(rounded, undefined, size)).toContain('curve to 90% 50%');
      // Radius 40 on an 80 px square is a circle: the box is unchanged.
      expect(pathBounds(rounded, size)).toEqual({ x: 10, y: 10, width: 80, height: 80 });
    });

    it('puts the radius handle in the middle of the arc, moving along the bisector', () => {
      const handle = radiusHandle(setRadius(square(), 1, 20), 1, size)!;
      // At a right angle the arc's middle is r·(√2 − 1) from the corner, halfway between
      // the edges, and the radius grows √2 + 1 times as fast as the handle moves.
      const d = 20 * (Math.SQRT2 - 1);
      expect(handle.distance).toBeCloseTo(d);
      expect(round(handle.point)).toEqual(
        round({ x: 90 - d / Math.SQRT2, y: 10 + d / Math.SQRT2 }),
      );
      expect(handle.direction.x).toBeCloseTo(-Math.SQRT1_2);
      expect(handle.direction.y).toBeCloseTo(Math.SQRT1_2);
      expect(handle.radiusPerPixel).toBeCloseTo(Math.SQRT2 + 1);
      // The 80 px edges leave room for a radius of 40.
      expect(handle.maxRadius).toBe(40);
    });

    it('puts the handle where the arc is when the radius is too big to fit', () => {
      const handle = radiusHandle(setRadius(square(), 1, 1000), 1, size)!;
      expect(handle.distance).toBeCloseTo(40 * (Math.SQRT2 - 1));
    });

    it('has no radius handle for sharp, smooth or open-ended nodes', () => {
      expect(radiusHandle(square(), 1, size)).toBeNull();
      expect(radiusHandle(setSmooth(square(), 1, true), 1, size)).toBeNull();
      const open = { ...setRadius(square(), 0, 20), closed: false };
      expect(radiusHandle(open, 0, size)).toBeNull();
    });

    it('starts with a quarter of the shorter neighbouring line', () => {
      const path = moveNode(square(), 2, { x: 90, y: 50 });
      // Node 1 at (90, 10) has 80 px to node 0 and 40 px to node 2.
      expect(defaultRadius(path, 1, size)).toBe(10);
    });
  });
});

describe('clipPath', () => {
  const box = (path: FreePath | null) => (path ? pathBounds(path) : null);

  it('cuts a square in half along the edge, with sharp corners', () => {
    const half = clipPath(pathFromRect({ x: 0, y: 0, width: 100, height: 100 }), {
      x: 0,
      y: 0,
      width: 50,
      height: 100,
    })!;

    expect(half.closed).toBe(true);
    expect(half.nodes.map((n) => [n.x, n.y])).toEqual([
      [50, 100],
      [0, 100],
      [0, 0],
      [50, 0],
    ]);
    expect(half.nodes.every((n) => nodeType(n) === 'sharp')).toBe(true);
  });

  it('keeps the curve of a circle and cuts it straight', () => {
    const circle = pathFromEllipse({ x: 0, y: 0, width: 100, height: 100 });
    const cut = clipPath(circle, { x: 0, y: 0, width: 100, height: 30 })!;
    const bounds = box(cut)!;

    // At 30% down, a circle of radius 50 around (50, 50) is 2 × √(50² − 20²) wide.
    const halfWidth = Math.sqrt(50 * 50 - 20 * 20);
    expect(bounds.y).toBeCloseTo(0);
    expect(bounds.height).toBeCloseTo(30);
    expect(bounds.x).toBeCloseTo(50 - halfWidth, 1);
    expect(bounds.width).toBeCloseTo(2 * halfWidth, 1);
    // Where the curve was cut, a smooth node keeps it, with no handle along the cut.
    const ends = cut.nodes.filter((n) => Math.abs(n.y - 30) < 1e-9);
    expect(ends).toHaveLength(2);
    expect(ends.every((n) => n.smooth)).toBe(true);
    expect(
      ends.map(
        (n) => Math.hypot(n.handleIn.x, n.handleIn.y) * Math.hypot(n.handleOut.x, n.handleOut.y),
      ),
    ).toEqual([0, 0]);
    // The top node stays smooth where it was, its handles shortened with the curves they shape.
    const top = cut.nodes.find((n) => n.x === 50 && n.y === 0)!;
    expect(top.smooth).toBe(true);
    expect(top.handleIn.y).toBe(0);
    expect(top.handleOut.x).toBeLessThan(circle.nodes[0].handleOut.x);
  });

  it('cuts a circle through its nodes into a half, keeping its curves', () => {
    const circle = pathFromEllipse({ x: 0, y: 0, width: 100, height: 100 });
    const top = clipPath(circle, { x: 0, y: 0, width: 100, height: 50 })!;

    expect(top.nodes).toHaveLength(3);
    expect(box(top)).toEqual({ x: 0, y: 0, width: 100, height: 50 });
    expect(top.nodes[1]).toBe(circle.nodes[0]);
  });

  it('keeps rounded corners that stay inside', () => {
    const rounded = setRadius(pathFromRect({ x: 10, y: 10, width: 80, height: 80 }), 0, 12);
    const cut = clipPath(rounded, { x: 0, y: 0, width: 60, height: 100 })!;

    expect(cut.nodes.find((n) => n.x === 10 && n.y === 10)?.radius).toBe(12);
    expect(box(cut)).toEqual({ x: 10, y: 10, width: 50, height: 80 });
  });

  it('returns the same path when nothing is outside, and null when nothing is inside', () => {
    const square = pathFromRect({ x: 10, y: 10, width: 20, height: 20 });
    expect(clipPath(square, { x: 0, y: 0, width: 100, height: 100 })).toBe(square);
    expect(clipPath(square, { x: 50, y: 50, width: 50, height: 50 })).toBeNull();
    expect(clipPath(EMPTY_PATH, { x: 0, y: 0, width: 1, height: 1 })).toBe(EMPTY_PATH);
  });
});
