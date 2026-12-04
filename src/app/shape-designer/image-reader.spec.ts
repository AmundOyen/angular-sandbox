import { fitImageSize, MAX_IMAGE_SIDE } from './image-reader';

describe('fitImageSize', () => {
  it('scales an image down so its longest side fits', () => {
    expect(fitImageSize(4096, 1024)).toEqual({ width: MAX_IMAGE_SIDE, height: 512 });
    expect(fitImageSize(300, 9000, 600)).toEqual({ width: 20, height: 600 });
  });

  it('leaves a small image as it is, and never goes below a pixel', () => {
    expect(fitImageSize(640, 480)).toEqual({ width: 640, height: 480 });
    expect(fitImageSize(1, 10000, 100)).toEqual({ width: 1, height: 100 });
  });
});
