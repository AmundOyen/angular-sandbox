import { addNode, closePath, EMPTY_PATH, FreePath } from '../shape-core';
import { clipPath, cropStyles, freeMaskCss, maskCss } from './mask';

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

describe('mask', () => {
  describe('css', () => {
    const rect = { x: 10, y: 20, width: 50, height: 25 };

    it('builds a clip-path inset', () => {
      expect(clipPath(rect)).toBe('inset(20% 40% 55% 10%)');
    });

    it('builds crop styles that scale the area to the container', () => {
      expect(cropStyles(rect, 800, 400)).toEqual({
        aspectRatio: '400 / 100',
        width: '200%',
        left: '-20%',
        top: '-80%',
      });
    });

    it('generates copyable CSS for both modes', () => {
      expect(maskCss('clip', rect, 800, 400)).toContain('clip-path: inset(20% 40% 55% 10%);');
      const crop = maskCss('crop', rect, 800, 400);
      expect(crop).toContain('aspect-ratio: 400 / 100;');
      expect(crop).toContain('width: 200%;');
      expect(crop).not.toContain('border-radius');
    });

    it('builds an ellipse clip-path for a circle', () => {
      expect(clipPath(rect, 'circle')).toBe('ellipse(25% 12.5% at 35% 32.5%)');
    });

    it('generates round CSS for both modes', () => {
      expect(maskCss('clip', rect, 800, 400, 'circle')).toContain(
        'clip-path: ellipse(25% 12.5% at 35% 32.5%);',
      );
      expect(maskCss('crop', rect, 800, 400, 'circle')).toContain('border-radius: 50%;');
    });
  });

  describe('free-form css', () => {
    it('clips in place, or crops to the bounding box and clips inside it', () => {
      expect(freeMaskCss('clip', triangle(), 800, 400)).toBe(
        '.masked-image {\n  clip-path: shape(from 10% 10%, line to 90% 10%, line to 50% 90%, close);\n}\n',
      );
      const crop = freeMaskCss('crop', triangle(), 800, 400);
      expect(crop).toContain('aspect-ratio: 640 / 320;');
      expect(crop).toContain(
        'clip-path: shape(from 0% 0%, line to 100% 0%, line to 50% 100%, close);',
      );
      expect(crop).toContain('width: 125%;');
    });

    it('has no CSS until there are three nodes', () => {
      expect(freeMaskCss('clip', addNode(EMPTY_PATH, { x: 1, y: 1 }), 800, 400)).toBe('');
    });
  });
});
