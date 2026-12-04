import { addNode, closePath, EMPTY_PATH, RATIO_PRESETS } from '../shape-core';
import {
  createImageShape,
  createShape,
  DEFAULT_TEMPLATE,
  Drawing,
  EMPTY_DRAWING,
  setImageMask,
  Shape,
} from './drawing';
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

  describe('with an image', () => {
    const photo = setImageMask(
      createImageShape(EMPTY_DRAWING, {
        src: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        width: 400,
        height: 300,
        name: 'beach.jpg',
      }),
      'free',
    );
    const withImage: Drawing = { ...EMPTY_DRAWING, shapes: [photo] };
    const imageFileWith = (edit: (image: Record<string, any>) => void) => {
      const file = JSON.parse(drawingToJson(withImage));
      edit(file.shapes[0].image);
      return JSON.stringify(file);
    };

    it('reads back the picture and its mask', () => {
      expect(drawingFromJson(drawingToJson(withImage))).toEqual(withImage);
      expect(JSON.parse(drawingToJson(drawing)).shapes[0].image).toBeUndefined();
    });

    it('reads back an image that reaches past the artboard', () => {
      const past: Drawing = {
        ...withImage,
        shapes: [{ ...photo, rect: { x: -40, y: 30, width: 150, height: 120 } }],
      };
      expect(drawingFromJson(drawingToJson(past))).toEqual(past);

      const file = JSON.parse(drawingToJson(past));
      file.shapes[0].rect.width = 0;
      expect(() => drawingFromJson(JSON.stringify(file))).toThrowError(
        "The drawing's shapes[0].rect is missing or invalid.",
      );
      file.shapes[0].rect = { ...file.shapes[0].rect, width: 10, x: '5' };
      expect(() => drawingFromJson(JSON.stringify(file))).toThrowError(
        "The drawing's shapes[0].rect.x is missing or invalid.",
      );
      // Other shapes stay on the artboard.
      file.shapes[0] = {
        ...file.shapes[0],
        kind: 'rect',
        image: undefined,
        rect: past.shapes[0].rect,
      };
      expect(() => drawingFromJson(JSON.stringify(file))).toThrowError(
        "The drawing's shapes[0].rect.x is missing or invalid.",
      );
    });

    it('only takes a picture that needs nothing fetched', () => {
      for (const src of [
        'https://example.com/beach.jpg',
        'data:image/svg+xml;base64,PHN2Zz4=',
        'data:image/png;base64,"onload',
      ]) {
        expect(() => drawingFromJson(imageFileWith((image) => (image['src'] = src)))).toThrowError(
          "The drawing's shapes[0].image.src must be a PNG, JPEG, GIF or WebP image as a data URL.",
        );
      }
    });

    it.each([
      [
        'shapes[0].image',
        (image: Record<string, any>) => Object.keys(image).forEach((k) => delete image[k]),
      ],
      ['shapes[0].image.width', (image: Record<string, any>) => (image['width'] = 0)],
      ['shapes[0].image.height', (image: Record<string, any>) => (image['height'] = 2.5)],
      ['shapes[0].image.mask', (image: Record<string, any>) => (image['mask'] = 'circle')],
      ['shapes[0].image.mask.kind', (image: Record<string, any>) => (image['mask'].kind = 'image')],
      ['shapes[0].image.mask.path', (image: Record<string, any>) => delete image['mask'].path],
    ])('rejects an invalid %s', (field, edit) => {
      const json = imageFileWith(edit);
      const message =
        field === 'shapes[0].image'
          ? "The drawing's shapes[0].image.src must be a PNG, JPEG, GIF or WebP image as a data URL."
          : `The drawing's ${field} is missing or invalid.`;
      expect(() => drawingFromJson(json)).toThrowError(new DrawingJsonError(message));
    });

    it('rejects an image layer without a picture', () => {
      const json = JSON.stringify({
        ...JSON.parse(drawingToJson(withImage)),
        shapes: [{ ...JSON.parse(drawingToJson(withImage)).shapes[0], image: undefined }],
      });
      expect(() => drawingFromJson(json)).toThrowError(
        "The drawing's shapes[0].image is missing or invalid.",
      );
    });
  });
});
