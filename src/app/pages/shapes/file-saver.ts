import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';

/** Saves files the page makes, and renders SVG to PNG; a separate service so tests can fake it. */
@Injectable({ providedIn: 'root' })
export class FileSaver {
  private readonly document = inject(DOCUMENT);

  /** Downloads a file with the given name. */
  save(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const link = this.document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  }

  /** Draws an SVG document onto a canvas of the given size and encodes it as PNG. */
  async svgToPng(svg: string, width: number, height: number): Promise<Blob> {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = this.document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('No 2D canvas');
      }
      context.drawImage(image, 0, 0, width, height);
      return await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No PNG'))), 'image/png'),
      );
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}
