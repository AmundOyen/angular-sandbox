import { addNode, closePath, EMPTY_PATH, FreePath, pathBounds, RATIO_PRESETS } from '../shape-core';
import {
  arrangeShape,
  arrangeShapes,
  contentBounds,
  convertShape,
  createImageShape,
  createShape,
  cutImageAtArtboard,
  DEFAULT_TEMPLATE,
  Drawing,
  drawingToSvg,
  duplicateShape,
  duplicateShapes,
  EMPTY_DRAWING,
  findShape,
  fitImageToBox,
  ImageMask,
  imageOnArtboard,
  imageOutline,
  layerRatio,
  maskFrame,
  minArtboardSize,
  moveShapes,
  moveShapeTo,
  nextShapeName,
  removeShapes,
  resizeArtboard,
  selectionBounds,
  setImageMask,
  setShapeOrientation,
  setShapeRatio,
  Shape,
  shapeGraphic,
  shapeLines,
  shapesTouching,
  updateMask,
  updateMaskInFrame,
  updateShapes,
} from './drawing';

const SIZE = { width: 800, height: 600 };
const ratio = (id: string) => RATIO_PRESETS.find((preset) => preset.id === id)!;

/** A rectangle at 80, 60 that is 320 × 240 px on the 800 × 600 artboard. */
function shape(change: Partial<Shape> = {}): Shape {
  return {
    id: 'r',
    name: 'Rectangle 1',
    kind: 'rect',
    rect: { x: 10, y: 10, width: 40, height: 40 },
    path: EMPTY_PATH,
    ...DEFAULT_TEMPLATE,
    ...change,
  };
}

/** A closed triangle around 160, 120 to 560, 480 px. */
function triangle(): FreePath {
  return closePath(
    [
      { x: 20, y: 20 },
      { x: 70, y: 25 },
      { x: 50, y: 80 },
    ].reduce(addNode, EMPTY_PATH),
  );
}

function drawing(...shapes: Shape[]): Drawing {
  return { ...EMPTY_DRAWING, shapes };
}

const ids = (d: Drawing) => d.shapes.map((s) => s.id);

describe('nextShapeName', () => {
  it('numbers shapes of each kind on from the highest number', () => {
    const shapes = [
      shape({ name: 'Rectangle 1' }),
      shape({ name: 'Rectangle 3' }),
      shape({ name: 'Circle 1', kind: 'circle' }),
      shape({ name: 'Logo' }),
    ];
    expect(nextShapeName('rect', shapes)).toBe('Rectangle 4');
    expect(nextShapeName('circle', shapes)).toBe('Circle 2');
    expect(nextShapeName('free', shapes)).toBe('Free form 1');
    expect(nextShapeName('rect', [])).toBe('Rectangle 1');
  });
});

describe('createShape', () => {
  it('names a new shape after its kind and paints it like the template', () => {
    const rect = { x: 5, y: 5, width: 10, height: 10 };
    const created = createShape(
      drawing(shape()),
      'circle',
      { rect },
      {
        ...DEFAULT_TEMPLATE,
        fill: '#ff0000',
      },
    );

    expect(created.id).toMatch(/^shape-/);
    expect(created).toEqual(
      expect.objectContaining({ name: 'Circle 1', kind: 'circle', rect, path: EMPTY_PATH }),
    );
    expect(created.fill).toBe('#ff0000');
  });
});

describe('duplicateShape', () => {
  it('puts a copy just above the original, 10 px down and to the right', () => {
    const d = drawing(shape({ id: 'a' }), shape({ id: 'b', name: 'Rectangle 2' }));
    const result = duplicateShape(d, 'a');

    expect(ids(result.drawing)).toEqual(['a', result.id, 'b']);
    const copy = result.drawing.shapes[1];
    expect(copy.name).toBe('Rectangle 1 copy');
    expect(copy.rect.x).toBeCloseTo(11.25);
    expect(copy.rect.y).toBeCloseTo(10 + 100 / 60);
    expect(copy.rect.width).toBe(40);
  });

  it('moves the nodes of a free-form copy', () => {
    const d = drawing(shape({ kind: 'free', name: 'Free form 1', path: triangle() }));
    const copy = duplicateShape(d, 'r').drawing.shapes[1];

    expect(copy.path.nodes[0].x).toBeCloseTo(21.25);
    expect(copy.path.closed).toBe(true);
  });

  it('leaves the drawing alone for an unknown shape', () => {
    const d = drawing(shape());
    expect(duplicateShape(d, 'nope')).toEqual({ drawing: d });
  });
});

describe('arrangeShape', () => {
  const d = drawing(shape({ id: 'a' }), shape({ id: 'b' }), shape({ id: 'c' }));

  it('brings a shape forward or to the front', () => {
    expect(ids(arrangeShape(d, 'b', 'forward'))).toEqual(['a', 'c', 'b']);
    expect(ids(arrangeShape(d, 'a', 'front'))).toEqual(['b', 'c', 'a']);
  });

  it('sends a shape backward or to the back', () => {
    expect(ids(arrangeShape(d, 'b', 'backward'))).toEqual(['b', 'a', 'c']);
    expect(ids(arrangeShape(d, 'c', 'back'))).toEqual(['c', 'a', 'b']);
  });

  it('returns the same drawing when the shape cannot move that way', () => {
    expect(arrangeShape(d, 'c', 'forward')).toBe(d);
    expect(arrangeShape(d, 'a', 'back')).toBe(d);
    expect(arrangeShape(d, 'nope', 'front')).toBe(d);
  });

  it('keeps a moved index inside the list', () => {
    expect(ids(moveShapeTo(d, 'a', 99))).toEqual(['b', 'c', 'a']);
    expect(ids(moveShapeTo(d, 'c', -5))).toEqual(['c', 'a', 'b']);
  });
});

describe('convertShape', () => {
  it('turns a rectangle into a free-form shape with the same outline', () => {
    const free = convertShape(shape(), 'free', SIZE, []);

    expect(free.kind).toBe('free');
    expect(free.name).toBe('Free form 1');
    expect(free.path.closed).toBe(true);
    expect(free.path.nodes).toHaveLength(4);
    expect(pathBounds(free.path, SIZE)).toEqual({ x: 10, y: 10, width: 40, height: 40 });
  });

  it('turns a circle into a free-form shape around the same box', () => {
    const free = convertShape(shape({ kind: 'circle', name: 'Circle 1' }), 'free', SIZE, []);
    const bounds = pathBounds(free.path, SIZE)!;

    expect(bounds.x).toBeCloseTo(10);
    expect(bounds.y).toBeCloseTo(10);
    expect(bounds.width).toBeCloseTo(40);
    expect(bounds.height).toBeCloseTo(40);
  });

  it('turns a free-form shape into a rectangle filling the box around it', () => {
    const free = shape({ kind: 'free', name: 'Logo', path: triangle() });
    const rect = convertShape(free, 'rect', SIZE, []);

    expect(rect.name).toBe('Logo');
    expect(rect.rect).toEqual({ x: 20, y: 20, width: 50, height: 60 });
  });

  it('numbers an automatic name among the other shapes of the new kind', () => {
    const others = [shape({ id: 'c', kind: 'circle', name: 'Circle 1' })];
    const circle = convertShape(shape(), 'circle', SIZE, others);

    expect(circle.name).toBe('Circle 2');
    expect(circle.rect).toEqual(shape().rect);
  });

  it('returns the same shape for its own kind', () => {
    const rect = shape();
    expect(convertShape(rect, 'rect', SIZE, [])).toBe(rect);
  });
});

describe('setShapeRatio', () => {
  it('shrinks the rectangle around its centre to the ratio in pixels', () => {
    // 320 × 240 px becomes 240 × 240 px.
    const square = setShapeRatio(shape(), ratio('1:1'), SIZE);

    expect(square.ratio.id).toBe('1:1');
    expect(square.rect.x).toBeCloseTo(15);
    expect(square.rect.y).toBeCloseTo(10);
    expect(square.rect.width * 8).toBeCloseTo(240);
    expect(square.rect.height * 6).toBeCloseTo(240);
  });
});

describe('setShapeOrientation', () => {
  it('turns a 4:3 rectangle to portrait and back without shrinking it', () => {
    const landscape = setShapeRatio(shape(), ratio('4:3'), SIZE);
    const portrait = setShapeOrientation(landscape, 'portrait', SIZE);

    expect(portrait.orientation).toBe('portrait');
    expect(portrait.rect.width * 8).toBeCloseTo(240);
    expect(portrait.rect.height * 6).toBeCloseTo(320);

    const back = setShapeOrientation(portrait, 'landscape', SIZE).rect;
    expect(back.x).toBeCloseTo(10);
    expect(back.y).toBeCloseTo(10);
    expect(back.width).toBeCloseTo(40);
    expect(back.height).toBeCloseTo(40);
  });
});

describe('resizeArtboard', () => {
  const d = drawing(shape());

  it('keeps the shapes where they are in pixels', () => {
    const bigger = resizeArtboard(d, 1600, 1200);

    expect(bigger.width).toBe(1600);
    expect(bigger.height).toBe(1200);
    expect(bigger.shapes[0].rect).toEqual({ x: 5, y: 5, width: 20, height: 20 });
  });

  it('scales free-form nodes the same way', () => {
    const free = drawing(shape({ kind: 'free', path: triangle() }));
    const wider = resizeArtboard(free, 1600, 600);

    expect(wider.shapes[0].path.nodes.map((n) => n.x)).toEqual([10, 35, 25]);
    expect(wider.shapes[0].path.nodes.map((n) => n.y)).toEqual([20, 25, 80]);
  });

  it("doesn't get smaller than the shapes reach", () => {
    expect(minArtboardSize(d)).toEqual({ width: 400, height: 300 });

    const smallest = resizeArtboard(d, 100, 100);
    expect([smallest.width, smallest.height]).toEqual([400, 300]);
    expect(smallest.shapes[0].rect).toEqual({ x: 20, y: 20, width: 80, height: 80 });
  });

  it("doesn't get bigger than the largest artboard, and rounds to whole pixels", () => {
    expect(resizeArtboard(d, 9000, 600.4).width).toBe(4000);
    expect(resizeArtboard(d, 9000, 600.4).height).toBe(600);
  });

  it('returns the same drawing for the same size', () => {
    expect(resizeArtboard(d, 800, 600)).toBe(d);
  });

  it('allows any size without shapes', () => {
    expect(minArtboardSize(EMPTY_DRAWING)).toEqual({ width: 1, height: 1 });
  });
});

describe('shapeGraphic', () => {
  const paint = { fill: '#90caf9', stroke: '#1565c0', strokeWidth: 2 };

  it('draws a rectangle in artboard pixels', () => {
    expect(shapeGraphic(shape(), SIZE)).toEqual({
      id: 'r',
      paint,
      element: 'rect',
      x: 80,
      y: 60,
      width: 320,
      height: 240,
    });
  });

  it('draws a circle as an ellipse filling its box', () => {
    expect(shapeGraphic(shape({ kind: 'circle' }), SIZE)).toEqual({
      id: 'r',
      paint,
      element: 'ellipse',
      cx: 240,
      cy: 180,
      rx: 160,
      ry: 120,
    });
  });

  it('draws a free-form shape as a path in pixels', () => {
    expect(shapeGraphic(shape({ kind: 'free', path: triangle() }), SIZE)).toEqual({
      id: 'r',
      paint,
      element: 'path',
      d: 'M160 120 L560 150 L400 480 Z',
    });
  });

  it('paints no fill or stroke as none', () => {
    const graphic = shapeGraphic(shape({ fill: null, stroke: null }), SIZE);
    expect(graphic?.paint).toEqual({ fill: 'none', stroke: 'none', strokeWidth: 2 });
  });

  it('draws nothing for a free-form shape with a single node', () => {
    const dot = shape({ kind: 'free', path: addNode(EMPTY_PATH, { x: 50, y: 50 }) });
    expect(shapeGraphic(dot, SIZE)).toBeNull();
  });
});

describe('contentBounds', () => {
  it('is null without shapes', () => {
    expect(contentBounds(EMPTY_DRAWING)).toBeNull();
  });

  it('includes half the stroke, in whole pixels', () => {
    expect(contentBounds(drawing(shape()))).toEqual({ x: 79, y: 59, width: 322, height: 242 });
    expect(contentBounds(drawing(shape({ stroke: null })))).toEqual({
      x: 80,
      y: 60,
      width: 320,
      height: 240,
    });
  });

  it('covers every shape', () => {
    const circle = shape({
      kind: 'circle',
      stroke: null,
      rect: { x: 60, y: 50, width: 20, height: 20 },
    });
    expect(contentBounds(drawing(shape({ stroke: null }), circle))).toEqual({
      x: 80,
      y: 60,
      width: 560,
      height: 360,
    });
  });

  it("doesn't reach past the artboard", () => {
    const full = shape({ rect: { x: 0, y: 0, width: 100, height: 100 }, strokeWidth: 10 });
    expect(contentBounds(drawing(full))).toEqual({ x: 0, y: 0, width: 800, height: 600 });
  });

  it('covers an open free-form line', () => {
    const line = [
      { x: 10, y: 10 },
      { x: 50, y: 50 },
    ].reduce(addNode, EMPTY_PATH);
    expect(contentBounds(drawing(shape({ kind: 'free', path: line })))).toEqual({
      x: 79,
      y: 59,
      width: 322,
      height: 242,
    });
  });
});

describe('drawingToSvg', () => {
  it('writes the artboard and its shapes, bottom first', () => {
    const circle = shape({ id: 'c', kind: 'circle', fill: '#e53935', stroke: null });
    expect(drawingToSvg(drawing(shape(), circle))).toBe(
      [
        '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">',
        '  <rect x="0" y="0" width="800" height="600" fill="#ffffff"/>',
        '  <rect x="80" y="60" width="320" height="240" fill="#90caf9" stroke="#1565c0" stroke-width="2"/>',
        '  <ellipse cx="240" cy="180" rx="160" ry="120" fill="#e53935"/>',
        '</svg>',
        '',
      ].join('\n'),
    );
  });

  it('crops to the shapes', () => {
    const svg = drawingToSvg(drawing(shape()), 'content');

    expect(svg).toContain('width="322" height="242" viewBox="79 59 322 242"');
    expect(svg).toContain('<rect x="79" y="59" width="322" height="242" fill="#ffffff"/>');
  });

  it('is empty when cropping to no shapes', () => {
    expect(drawingToSvg(EMPTY_DRAWING, 'content')).toBe('');
    expect(drawingToSvg(EMPTY_DRAWING, 'canvas')).toContain('fill="#ffffff"');
  });

  it('leaves out a transparent background and an unfilled shape', () => {
    const svg = drawingToSvg({ ...drawing(shape({ fill: null })), background: null });

    expect(svg).not.toContain('<rect x="0"');
    expect(svg).toContain('fill="none" stroke="#1565c0"');
  });

  it('escapes a title', () => {
    expect(drawingToSvg(drawing(), 'canvas', 'A & "B" <c>')).toContain(
      '<title>A &amp; &quot;B&quot; &lt;c></title>',
    );
  });
});

describe('several shapes', () => {
  /** Bottom first: a at 10–50, b at 60–80 across, and a free-form triangle c lower down. */
  const d = drawing(
    shape({ id: 'a' }),
    shape({ id: 'b', rect: { x: 60, y: 10, width: 20, height: 30 } }),
    shape({ id: 'c', kind: 'free', path: triangle() }),
  );

  it('restyles and removes them together', () => {
    const red = updateShapes(d, ['a', 'c'], { fill: '#ff0000' });
    expect(red.shapes.map((s) => s.fill)).toEqual(['#ff0000', DEFAULT_TEMPLATE.fill, '#ff0000']);

    expect(ids(removeShapes(d, ['a', 'c']))).toEqual(['b']);
  });

  it('duplicates each just above its original', () => {
    const result = duplicateShapes(d, ['a', 'b', 'nope']);

    expect(result.ids).toHaveLength(2);
    expect(ids(result.drawing)).toEqual(['a', result.ids[0], 'b', result.ids[1], 'c']);
  });

  it('moves them together, as far as all of them can go', () => {
    const moved = moveShapes(d, ['a', 'b'], 30, 0);

    // b's right edge, at 80, can only go 20 further.
    expect(moved.shapes[0].rect.x).toBe(30);
    expect(moved.shapes[1].rect.x).toBe(80);
    expect(moved.shapes[2]).toBe(d.shapes[2]);
  });

  it('moves free-form shapes with them', () => {
    const moved = moveShapes(d, ['a', 'c'], 0, 5);

    expect(moved.shapes[0].rect.y).toBe(15);
    expect(moved.shapes[2].path.nodes.map((n) => n.y)).toEqual([25, 30, 85]);
  });

  it("returns the same drawing when they can't move", () => {
    expect(moveShapes(d, ['b'], 0, -20)).not.toBe(d);
    expect(moveShapes(d, ['a', 'b'], 0, -20).shapes[0].rect.y).toBe(0);
    expect(moveShapes(moveShapes(d, ['a'], -10, 0), ['a'], -5, 0).shapes[0].rect.x).toBe(0);
    expect(moveShapes(d, [], 5, 5)).toBe(d);
  });

  it('finds the box around them', () => {
    expect(selectionBounds(d, ['a', 'b'])).toEqual({ x: 10, y: 10, width: 70, height: 40 });
    expect(selectionBounds(d, ['c'])).toEqual({ x: 20, y: 20, width: 50, height: 60 });
    expect(selectionBounds(d, [])).toBeNull();
  });

  it('finds the shapes a marquee touches', () => {
    expect(shapesTouching(d, { x: 45, y: 0, width: 20, height: 12 })).toEqual(['a', 'b']);
    expect(shapesTouching(d, { x: 0, y: 70, width: 30, height: 30 })).toEqual(['c']);
    expect(shapesTouching(d, { x: 85, y: 85, width: 10, height: 10 })).toEqual([]);
  });

  it("lists the other shapes' edges and centres to snap to", () => {
    expect(shapeLines(d, ['a', 'c'])).toEqual({ xs: [60, 70, 80], ys: [10, 25, 40] });
  });

  describe('arranged', () => {
    const four = drawing(
      shape({ id: 'a' }),
      shape({ id: 'b' }),
      shape({ id: 'c' }),
      shape({ id: 'd' }),
    );

    it('come to the front or go to the back in their own order', () => {
      expect(ids(arrangeShapes(four, ['c', 'a'], 'front'))).toEqual(['b', 'd', 'a', 'c']);
      expect(ids(arrangeShapes(four, ['d', 'b'], 'back'))).toEqual(['b', 'd', 'a', 'c']);
    });

    it('each move one step past a shape that is not moving', () => {
      expect(ids(arrangeShapes(four, ['a', 'c'], 'forward'))).toEqual(['b', 'a', 'd', 'c']);
      expect(ids(arrangeShapes(four, ['b', 'd'], 'backward'))).toEqual(['b', 'a', 'd', 'c']);
    });

    it('move up together when they are next to each other', () => {
      expect(ids(arrangeShapes(four, ['a', 'b'], 'forward'))).toEqual(['c', 'a', 'b', 'd']);
    });

    it('stay at the top or bottom when already there', () => {
      expect(ids(arrangeShapes(four, ['c', 'd'], 'forward'))).toEqual(['a', 'b', 'c', 'd']);
      expect(arrangeShapes(four, ['c', 'd'], 'forward')).toBe(four);
      expect(arrangeShapes(four, ['a', 'b'], 'back')).toBe(four);
      expect(arrangeShapes(four, [], 'front')).toBe(four);
    });
  });
});

describe('image layers', () => {
  const SRC = 'data:image/png;base64,iVBORw0KGgo=';
  /** A 400 × 300 px image, which an 800 × 600 artboard shows at its own size. */
  const photo = { src: SRC, width: 400, height: 300, name: 'Beach.photo.png' };

  /** An image 320 × 360 px at 160, 60 on the artboard, with a mask. */
  function image(mask: ImageMask | null): Shape {
    return shape({
      id: 'i',
      name: 'Photo',
      kind: 'image',
      rect: { x: 20, y: 10, width: 40, height: 60 },
      fill: null,
      stroke: null,
      image: { src: SRC, width: 400, height: 450, mask },
    });
  }

  describe('createImageShape', () => {
    it('adds an image at its own size in the middle, showing all of it', () => {
      const created = createImageShape(drawing(), photo);

      expect(created).toEqual(
        expect.objectContaining({
          name: 'Beach.photo',
          kind: 'image',
          rect: { x: 25, y: 25, width: 50, height: 50 },
          fill: null,
          stroke: null,
          image: { src: SRC, width: 400, height: 300, mask: null },
        }),
      );
    });

    it('shrinks a big image to fit and keeps it inside around a point', () => {
      const wide = { src: SRC, width: 1600, height: 600 };
      // 1600 px shrinks to 80% of 800 px, and 600 px with it to 240 px.
      expect(createImageShape(drawing(), wide, { x: 90, y: 50 }).rect).toEqual({
        x: 20,
        y: 30,
        width: 80,
        height: 40,
      });
    });

    it('numbers images without a file name', () => {
      const first = createImageShape(drawing(), { ...photo, name: undefined });
      expect(first.name).toBe('Image 1');
      expect(createImageShape(drawing(first), { ...photo, name: '.png' }).name).toBe('Image 2');
    });
  });

  it("resizes an image at its own ratio, in the artboard's percent", () => {
    const created = createImageShape(drawing(), { src: SRC, width: 1600, height: 600 });
    // 1600 / 600 for an 800 / 600 artboard.
    expect(layerRatio(created, SIZE)).toBeCloseTo(2);
    expect(layerRatio(shape({ kind: 'free' }), SIZE)).toBeNull();
    expect(layerRatio(shape({ ratio: ratio('1:1') }), SIZE)).toBeCloseTo(0.75);
  });

  describe('setImageMask', () => {
    it('starts as all of the image, fitted to the ratio', () => {
      expect(setImageMask(image(null), 'rect').image!.mask).toEqual({
        kind: 'rect',
        rect: { x: 0, y: 0, width: 100, height: 100 },
        path: EMPTY_PATH,
      });
      // 1:1 on a 400 × 450 px image.
      const square = setImageMask({ ...image(null), ratio: ratio('1:1') }, 'circle').image!.mask!;
      expect(square.rect.width).toBeCloseTo(100);
      expect(square.rect.height).toBeCloseTo((400 / 450) * 100);
      expect(setImageMask(image(null), 'free').image!.mask!.path.nodes).toHaveLength(4);
    });

    it('keeps its place when it becomes another kind', () => {
      const circle = image({
        kind: 'circle',
        rect: { x: 10, y: 20, width: 40, height: 40 },
        path: EMPTY_PATH,
      });

      const free = setImageMask(circle, 'free').image!.mask!;
      expect(free.kind).toBe('free');
      expect(pathBounds(free.path)).toEqual({ x: 10, y: 20, width: 40, height: 40 });

      const back = setImageMask({ ...circle, image: { ...circle.image!, mask: free } }, 'rect');
      expect(back.image!.mask!.rect).toEqual({ x: 10, y: 20, width: 40, height: 40 });
      expect(setImageMask(circle, 'rect').image!.mask!.rect).toEqual(circle.image!.mask!.rect);
    });

    it('shows all of the image again without one, and leaves shapes alone', () => {
      const masked = image({
        kind: 'rect',
        rect: { x: 10, y: 20, width: 40, height: 40 },
        path: EMPTY_PATH,
      });
      expect(setImageMask(masked, null).image!.mask).toBeNull();
      expect(setImageMask(masked, 'rect')).toBe(masked);
      expect(setImageMask(shape(), 'circle')).toEqual(shape());
    });

    it('fits a mask to a new ratio, not the image', () => {
      const masked = setImageMask(image(null), 'rect');
      const square = setShapeRatio(masked, ratio('1:1'), SIZE);

      expect(square.rect).toEqual(masked.rect);
      expect(square.image!.mask!.rect.height).toBeCloseTo((400 / 450) * 100);
    });
  });

  it('places its mask on the image, in percent of the artboard', () => {
    const masked = image({
      kind: 'free',
      rect: { x: 0, y: 0, width: 100, height: 100 },
      path: {
        closed: true,
        nodes: [
          {
            x: 50,
            y: 50,
            smooth: false,
            mirrored: false,
            radius: 10,
            handleIn: { x: 0, y: 0 },
            handleOut: { x: 10, y: 0 },
          },
        ],
      },
    });
    const outline = imageOutline(masked, SIZE);
    const [node] = outline.path.nodes;

    expect([node.x, node.y]).toEqual([40, 40]);
    expect(node.handleOut).toEqual({ x: 4, y: 0 });
    // 400 px of image shown 320 px wide.
    expect(node.radius).toBeCloseTo(8);
    expect(imageOutline(image(null), SIZE).rect).toEqual(masked.rect);
  });

  describe('reaching past the artboard', () => {
    /** The image's left half is off the artboard; its mask is in its right half. */
    const past = {
      ...image({ kind: 'circle', rect: { x: 50, y: 0, width: 50, height: 50 }, path: EMPTY_PATH }),
      rect: { x: -20, y: 10, width: 40, height: 60 },
    };

    it('edits its mask only on the part on the artboard', () => {
      expect(imageOnArtboard(past)).toEqual({ x: 50, y: 0, width: 50, height: 100 });
      expect(imageOnArtboard(image(null))).toEqual({ x: 0, y: 0, width: 100, height: 100 });
      const editor = maskFrame(past)!;
      expect(editor.frame).toEqual({ x: 0, y: 10, width: 20, height: 60 });
      expect(editor.size).toEqual({ width: 200, height: 450 });
      expect(editor.mask.rect).toEqual({ x: 0, y: 0, width: 100, height: 50 });
      expect(maskFrame(image(null))).toBeNull();

      const changed = updateMaskInFrame(drawing(past), 'i', editor.part, {
        rect: { x: 0, y: 0, width: 50, height: 50 },
      });
      expect(changed.shapes[0].image!.mask!.rect).toEqual({ x: 50, y: 0, width: 25, height: 50 });
    });

    it('edits a free-form mask in the same part, keeping its corner radii', () => {
      const node = {
        x: 75,
        y: 50,
        smooth: false,
        mirrored: false,
        radius: 12,
        handleIn: { x: -5, y: 0 },
        handleOut: { x: 5, y: 0 },
      };
      const free = {
        ...past,
        image: {
          ...past.image!,
          mask: {
            kind: 'free' as const,
            rect: past.image!.mask!.rect,
            path: { closed: true, nodes: [node] },
          },
        },
      };
      const editor = maskFrame(free)!;
      expect(editor.mask.path.nodes[0]).toEqual({
        ...node,
        x: 50,
        handleIn: { x: -10, y: 0 },
        handleOut: { x: 10, y: 0 },
      });
      const back = updateMaskInFrame(drawing(free), 'i', editor.part, { path: editor.mask.path });
      expect(back.shapes[0].image!.mask!.path.nodes[0]).toEqual(node);
    });

    it('starts a new mask on the part on the artboard', () => {
      const plain = { ...image(null), rect: past.rect };
      expect(setImageMask(plain, 'rect').image!.mask!.rect).toEqual({
        x: 50,
        y: 0,
        width: 50,
        height: 100,
      });
    });

    it('moves onto the artboard to show all of it without a mask', () => {
      expect(setImageMask(past, null).rect).toEqual({ x: 0, y: 10, width: 40, height: 60 });
      const huge = { ...past, rect: { x: -50, y: -50, width: 200, height: 200 } };
      expect(setImageMask(huge, null).rect).toEqual({ x: 0, y: 0, width: 100, height: 100 });
    });

    it('keeps a turned mask on the artboard', () => {
      // A 150 × 200 px portrait mask at the left edge of the part on the artboard.
      const portrait: Shape = {
        ...image({
          kind: 'rect',
          rect: { x: 50, y: 0, width: 37.5, height: (200 / 450) * 100 },
          path: EMPTY_PATH,
        }),
        rect: past.rect,
        ratio: ratio('4:3'),
        orientation: 'portrait',
      };
      const turned = setShapeOrientation(portrait, 'landscape', SIZE).image!.mask!.rect;
      expect(turned.x).toBeCloseTo(50);
      expect(turned.width).toBeCloseTo(50);
      expect(turned.height).toBeCloseTo((150 / 450) * 100);
    });
  });

  describe('dragged past the artboard', () => {
    const circle = image({
      kind: 'circle',
      rect: { x: 50, y: 0, width: 50, height: 50 },
      path: EMPTY_PATH,
    });
    const drag = (shape: Shape, dx: number, dy = 0, others: Shape[] = []) =>
      moveShapes(drawing(shape, ...others), [shape.id, ...others.map((o) => o.id)], dx, dy, {
        cut: true,
      });

    it('cuts a circle mask at the edge into a free-form one that keeps its curve', () => {
      // What shows spans 40–60% across; 50% further right, its right half is past the edge.
      const moved = drag(circle, 50);
      const cut = moved.shapes[0];

      expect(cut.rect.x).toBe(70);
      expect(cut.image!.mask!.kind).toBe('free');
      expect(cut.image!.mask!.rect).toEqual({ x: 50, y: 0, width: 25, height: 50 });
      const bounds = selectionBounds(moved, ['i'])!;
      expect(bounds.x).toBeCloseTo(90);
      expect(bounds.x + bounds.width).toBeCloseTo(100);
      // Cut through its middle, it is still as tall as the circle.
      expect(bounds.height).toBeCloseTo(30);
      // Without cutting, it stops at the edge as before.
      expect(moveShapes(drawing(circle), ['i'], 50, 0).shapes[0].rect.x).toBe(60);
    });

    it('leaves a sliver on the artboard however far it is dragged', () => {
      const moved = drag(circle, 200, -200);
      const bounds = selectionBounds(moved, ['i'])!;

      expect(bounds.x).toBeCloseTo(99);
      expect(bounds.y + bounds.height).toBeCloseTo(1);
    });

    it('cuts a rectangle mask to a smaller one, with a free ratio', () => {
      const square = {
        ...image({ kind: 'rect', rect: { x: 0, y: 0, width: 100, height: 50 }, path: EMPTY_PATH }),
        ratio: ratio('1:1'),
      };
      const cut = drag(square, 0, -30).shapes[0];

      // The image's top is 20% above the artboard: a third of its 60%.
      expect(cut.image!.mask!.rect.y).toBeCloseTo(100 / 3);
      expect(cut.image!.mask!.rect.height).toBeCloseTo(50 - 100 / 3);
      expect(cut.ratio).toEqual(RATIO_PRESETS[0]);
    });

    it('gives an image without a mask one for the part left on the artboard', () => {
      const cut = drag(image(null), 60).shapes[0];

      expect(cut.rect.x).toBe(80);
      expect(cut.image!.mask).toEqual({
        kind: 'rect',
        rect: { x: 0, y: 0, width: 50, height: 100 },
        path: EMPTY_PATH,
      });
    });

    it('stops where another shape dragged with it reaches the edge', () => {
      const rect = shape({ id: 'r', rect: { x: 70, y: 10, width: 20, height: 20 } });
      const moved = drag(circle, 30, 0, [rect]);

      expect(moved.shapes[1].rect.x).toBe(80);
      expect(moved.shapes[0].rect.x).toBe(30);
      expect(moved.shapes[0].image).toBe(circle.image);
    });

    it('is left as it is while nothing it shows is off the artboard', () => {
      expect(cutImageAtArtboard(circle)).toBe(circle);
      const past = { ...image(null), rect: { x: -20, y: 10, width: 40, height: 60 } };
      expect(cutImageAtArtboard(setImageMask(past, 'free'))).toEqual(setImageMask(past, 'free'));
    });
  });

  describe('masked by a circle', () => {
    const masked = image({
      kind: 'circle',
      rect: { x: 50, y: 0, width: 50, height: 50 },
      path: EMPTY_PATH,
    });

    it('covers only the part that shows, to select, snap to and crop', () => {
      const visible = { x: 40, y: 10, width: 20, height: 30 };
      expect(selectionBounds(drawing(masked), ['i'])).toEqual(visible);
      expect(shapesTouching(drawing(masked), { x: 20, y: 50, width: 10, height: 10 })).toEqual([]);
      expect(shapeLines(drawing(masked)).xs).toEqual([40, 50, 60]);
      expect(contentBounds(drawing(masked))).toEqual({ x: 320, y: 60, width: 160, height: 180 });
    });

    it('moves with its mask, which stays on the artboard while the rest goes past the edges', () => {
      // What shows spans 40–60% across and 10–40% down.
      const left = moveShapes(drawing(masked), ['i'], -50, 0).shapes[0];
      expect(left.rect).toEqual({ x: -20, y: 10, width: 40, height: 60 });
      expect(left.image).toBe(masked.image);
      expect(moveShapes(drawing(masked), ['i'], 0, 100).shapes[0].rect.y).toBe(70);
      // A copy is placed off its original only as far as what it shows can go.
      const atEdge = { ...masked, rect: { ...masked.rect, x: 60 } };
      const copy = duplicateShape(drawing(atEdge), 'i');
      expect(findShape(copy.drawing, copy.id!)!.rect.x).toBe(60);
    });

    it('needs an artboard only as big as what it shows', () => {
      expect(minArtboardSize(drawing(masked))).toEqual({ width: 480, height: 240 });
      const past = { ...masked, rect: { x: -20, y: 10, width: 40, height: 60 } };
      const wider = resizeArtboard(drawing(past), 1600, 600).shapes[0];
      // Its size and place in pixels stay, past the edge too.
      expect(wider.rect).toEqual({ x: -10, y: 10, width: 20, height: 60 });
    });

    it('is moved and resized by the box around what it shows', () => {
      const moved = fitImageToBox(masked, { x: 80, y: 70, width: 20, height: 30 }, SIZE);
      expect(moved.rect).toEqual({ x: 60, y: 70, width: 40, height: 60 });
      const smaller = fitImageToBox(masked, { x: 40, y: 10, width: 10, height: 15 }, SIZE);
      expect(smaller.rect).toEqual({ x: 30, y: 10, width: 20, height: 30 });
      expect(selectionBounds(drawing(smaller), ['i'])).toEqual({
        x: 40,
        y: 10,
        width: 10,
        height: 15,
      });
      // The box keeps the ratio of what shows: 160 × 180 px.
      expect(layerRatio(masked, SIZE)).toBeCloseTo(20 / 30);
    });

    it('changes only its mask', () => {
      const changed = updateMask(drawing(masked), 'i', {
        rect: { x: 0, y: 0, width: 10, height: 10 },
      });
      expect(changed.shapes[0].image!.mask!).toEqual(
        expect.objectContaining({ kind: 'circle', rect: { x: 0, y: 0, width: 10, height: 10 } }),
      );
      expect(
        updateMask(drawing(image(null)), 'i', { rect: masked.rect }).shapes[0].image!.mask,
      ).toBeNull();
    });

    it("isn't turned into a shape", () => {
      expect(convertShape(masked, 'rect', SIZE, [])).toBe(masked);
    });

    it('is drawn as the image cut to an ellipse, with the stroke around it', () => {
      const graphic = shapeGraphic({ ...masked, stroke: '#ff0000' }, SIZE);
      expect(graphic).toEqual({
        id: 'i',
        paint: { fill: 'none', stroke: '#ff0000', strokeWidth: 2 },
        element: 'image',
        href: SRC,
        x: 160,
        y: 60,
        width: 320,
        height: 360,
        clip: { element: 'ellipse', cx: 400, cy: 150, rx: 80, ry: 90 },
      });
    });

    it('is written to SVG with a clip path', () => {
      const svg = drawingToSvg(drawing(shape(), { ...masked, stroke: '#ff0000' }));

      expect(svg).toContain(
        '<clipPath id="clip-2"><ellipse cx="400" cy="150" rx="80" ry="90"/></clipPath>',
      );
      expect(svg).toContain(
        `<image href="${SRC}" x="160" y="60" width="320" height="360" preserveAspectRatio="none" clip-path="url(#clip-2)"/>`,
      );
      expect(svg).toContain(
        '<ellipse cx="400" cy="150" rx="80" ry="90" fill="none" stroke="#ff0000" stroke-width="2"/>',
      );
      expect(drawingToSvg(drawing(masked))).not.toContain('fill="none"');
    });
  });
});
