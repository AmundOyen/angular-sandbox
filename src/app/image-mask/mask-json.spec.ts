import { pathFromEllipse, pathFromRect } from './free-path';
import { RATIO_PRESETS } from './mask';
import { maskFromJson, MaskJsonError, maskToJson } from './mask-json';
import { DEFAULT_MASK, MaskValue } from './mask-value';

describe('mask JSON', () => {
  const free: MaskValue = {
    shape: 'free',
    rect: { x: 20, y: 25, width: 40, height: 50 },
    path: pathFromEllipse({ x: 20, y: 25, width: 40, height: 50 }),
    ratio: RATIO_PRESETS.find((p) => p.id === '4:3')!,
    orientation: 'portrait',
  };

  const json = (patch: Record<string, unknown>) =>
    JSON.stringify({ ...JSON.parse(maskToJson(DEFAULT_MASK)), ...patch });

  it('reads back what it writes', () => {
    // Through JSON, as it writes -0 as 0.
    expect(maskFromJson(maskToJson(free))).toEqual(JSON.parse(JSON.stringify(free)));
    expect(maskFromJson(maskToJson(DEFAULT_MASK))).toEqual(DEFAULT_MASK);
  });

  it('keeps rounded corner radii', () => {
    const path = pathFromRect(DEFAULT_MASK.rect);
    const rounded = { ...path, nodes: path.nodes.map((n) => ({ ...n, radius: 12 })) };
    const mask = { ...DEFAULT_MASK, shape: 'free' as const, path: rounded };
    expect(maskFromJson(maskToJson(mask)).path.nodes[2].radius).toBe(12);
  });

  it('stores the ratio by its id and marks the format', () => {
    const data = JSON.parse(maskToJson(free));
    expect(data).toMatchObject({ format: 'image-mask', version: 1, ratio: '4:3' });
  });

  it.each([
    ['not JSON', '{', 'not valid JSON'],
    ['other JSON', '{"hello":1}', 'not an image mask'],
    ['a newer version', json({ version: 2 }), 'version 2'],
    ['an unknown ratio', json({ ratio: '5:4' }), 'Unknown aspect ratio "5:4"'],
    ['an unknown shape', json({ shape: 'star' }), 'shape'],
    [
      'a rectangle outside the image',
      json({ rect: { x: 50, y: 0, width: 60, height: 10 } }),
      'rect',
    ],
    [
      'a node without handles',
      json({ path: { closed: true, nodes: [{ x: 1, y: 1, smooth: false, mirrored: false }] } }),
      'path.nodes[0].handleIn',
    ],
    [
      'a negative radius',
      json({
        path: {
          closed: true,
          nodes: [{ ...pathFromRect(DEFAULT_MASK.rect).nodes[0], radius: -1 }],
        },
      }),
      'radius',
    ],
  ])('rejects %s', (_, text, message) => {
    expect(() => maskFromJson(text)).toThrow(MaskJsonError);
    expect(() => maskFromJson(text)).toThrow(message);
  });
});
