import { addNode, closePath, EMPTY_PATH, RATIO_PRESETS } from '../shape-core';
import { createShape, DEFAULT_TEMPLATE, Drawing, EMPTY_DRAWING, Shape } from './drawing';
import { drawingFromJson, DrawingJsonError, drawingToJson } from './drawing-json';

const rect: Shape = {
  id: 'a',
  name: 'Rectangle 1',
  kind: 'rect',
  rect: { x: 10, y: 10, width: 40, height: 40 },
  path: EMPTY_PATH,
  ...DEFAULT_TEMPLATE,
  ratio: RATIO_PRESETS.find((preset) => preset.id === '4:3')!,
  orientation: 'portrait',
};

const free: Shape = {
  ...DEFAULT_TEMPLATE,
  id: 'b',
  name: 'Free form 1',
  kind: 'free',
  rect: { x: 10, y: 10, width: 80, height: 80 },
  path: closePath(
    [
      { x: 20, y: 20 },
      { x: 70, y: 25 },
      { x: 50, y: 80 },
    ].reduce(addNode, EMPTY_PATH),
  ),
  fill: null,
  strokeWidth: 0,
};

const drawing: Drawing = { width: 640, height: 480, background: null, shapes: [rect, free] };

/** The drawing's file, changed by `edit`, as JSON. */
function fileWith(edit: (file: Record<string, any>) => void): string {
  const file = JSON.parse(drawingToJson(drawing));
  edit(file);
  return JSON.stringify(file);
}

describe('drawing JSON', () => {
  it('reads back the drawing it wrote', () => {
    expect(drawingFromJson(drawingToJson(drawing))).toEqual(drawing);
  });

  it('reads back a free-form shape just started on the artboard', () => {
    const started = createShape(EMPTY_DRAWING, 'free', {
      path: addNode(EMPTY_PATH, { x: 5, y: 5 }),
    });
    const withShape = { ...EMPTY_DRAWING, shapes: [started] };

    expect(drawingFromJson(drawingToJson(withShape))).toEqual(withShape);
  });

  it('stores the format, version and each ratio by its id', () => {
    const file = JSON.parse(drawingToJson(drawing));

    expect(file.format).toBe('shape-drawing');
    expect(file.version).toBe(1);
    expect(file.shapes[0].ratio).toBe('4:3');
  });

  it('reads colours as lowercase', () => {
    const read = drawingFromJson(
      fileWith((file) => {
        file['background'] = '#ABCDEF';
        file['shapes'][0].stroke = '#FF0000';
      }),
    );
    expect(read.background).toBe('#abcdef');
    expect(read.shapes[0].stroke).toBe('#ff0000');
  });

  it('rejects text that is not a drawing', () => {
    expect(() => drawingFromJson('{')).toThrowError('The file is not valid JSON.');
    expect(() => drawingFromJson('{"format":"image-mask"}')).toThrowError(
      'The file is not a shape drawing.',
    );
    expect(() => drawingFromJson(fileWith((file) => (file['version'] = 2)))).toThrowError(
      "Drawing files of version 2 aren't supported.",
    );
  });

  it.each([
    ['width', (file: Record<string, any>) => (file['width'] = 0)],
    ['width', (file: Record<string, any>) => (file['width'] = 4001)],
    ['height', (file: Record<string, any>) => (file['height'] = 1.5)],
    ['background', (file: Record<string, any>) => (file['background'] = 'red')],
    ['shapes', (file: Record<string, any>) => (file['shapes'] = {})],
    ['shapes[0].fill', (file: Record<string, any>) => (file['shapes'][0].fill = '#fff')],
    ['shapes[0].strokeWidth', (file: Record<string, any>) => (file['shapes'][0].strokeWidth = 101)],
    ['shapes[0].strokeWidth', (file: Record<string, any>) => (file['shapes'][0].strokeWidth = -1)],
    ['shapes[0].name', (file: Record<string, any>) => (file['shapes'][0].name = ' ')],
    ['shapes[1].kind', (file: Record<string, any>) => (file['shapes'][1].kind = 'star')],
    ['shapes[0].rect', (file: Record<string, any>) => delete file['shapes'][0].rect],
    ['shapes[1].path', (file: Record<string, any>) => (file['shapes'][1].path = [])],
  ])('rejects an invalid %s', (field, edit) => {
    expect(() => drawingFromJson(fileWith(edit))).toThrowError(
      new DrawingJsonError(`The drawing's ${field} is missing or invalid.`),
    );
  });

  it('rejects an unknown ratio and repeated ids', () => {
    expect(() =>
      drawingFromJson(fileWith((file) => (file['shapes'][0].ratio = '5:4'))),
    ).toThrowError('Unknown aspect ratio "5:4" in shapes[0].');
    expect(() => drawingFromJson(fileWith((file) => (file['shapes'][1].id = 'a')))).toThrowError(
      'Two shapes in the drawing have the same id.',
    );
  });
});
