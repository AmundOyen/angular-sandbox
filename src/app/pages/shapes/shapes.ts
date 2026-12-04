import { CdkCopyToClipboard } from '@angular/cdk/clipboard';
import { Component, computed, inject, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  contentBounds,
  drawingFromJson,
  DrawingJsonError,
  drawingToJson,
  drawingToSvg,
  ShapeDesigner,
  ShapeViewer,
} from '../../shape-designer';
import { FileSaver } from './file-saver';
import { ShapesStore } from './shapes-store';

/** The base of the names files are saved under. */
const FILE_NAME = 'drawing';

@Component({
  imports: [
    CdkCopyToClipboard,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatSlideToggleModule,
    MatTooltipModule,
    ShapeDesigner,
    ShapeViewer,
  ],
  selector: 'app-shapes',
  styleUrl: './shapes.scss',
  templateUrl: './shapes.html',
})
export class Shapes {
  protected readonly store = inject(ShapesStore);
  private readonly files = inject(FileSaver);
  private readonly snackBar = inject(MatSnackBar);
  private readonly designer = viewChild.required(ShapeDesigner);

  protected readonly shapeCount = computed(() => this.store.drawing().shapes.length);

  /** The SVG to copy or download, cropped as the preview is. */
  protected readonly svg = computed(() => drawingToSvg(this.store.drawing(), this.store.fit()));

  /** The SVG as shown on the page, with each image's data cut short. */
  protected readonly svgCode = computed(() => shortenDataUrls(this.svg()));

  protected exportDrawing(): void {
    const blob = new Blob([drawingToJson(this.store.drawing())], { type: 'application/json' });
    this.files.save(blob, `${FILE_NAME}.json`);
  }

  protected async onDrawingSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Reset so choosing the same file again still fires a change event.
    input.value = '';
    if (!file) {
      return;
    }
    try {
      // Through the designer, so importing is a step that can be undone.
      this.designer().setDrawing(drawingFromJson(await file.text()));
      this.snackBar.open(`Drawing imported from "${file.name}"`, undefined, { duration: 2500 });
    } catch (error) {
      const reason = error instanceof DrawingJsonError ? ` ${error.message}` : '';
      this.snackBar.open(`Could not import "${file.name}".${reason}`, 'Dismiss');
    }
  }

  /** Removes every shape, keeping the artboard; the snackbar offers to undo it. */
  protected clear(): void {
    const designer = this.designer();
    designer.setDrawing({ ...this.store.drawing(), shapes: [] });
    this.snackBar
      .open('Drawing cleared', 'Undo', { duration: 5000 })
      .onAction()
      .subscribe(() => designer.undo());
  }

  protected downloadSvg(): void {
    this.files.save(new Blob([this.svg()], { type: 'image/svg+xml' }), `${FILE_NAME}.svg`);
  }

  protected async downloadPng(): Promise<void> {
    const drawing = this.store.drawing();
    const box =
      this.store.fit() === 'content'
        ? contentBounds(drawing)
        : { width: drawing.width, height: drawing.height };
    if (!box) {
      return;
    }
    try {
      const png = await this.files.svgToPng(this.svg(), box.width, box.height);
      this.files.save(png, `${FILE_NAME}.png`);
    } catch {
      this.snackBar.open('Could not render the PNG', 'Dismiss');
    }
  }

  protected onImageError(message: string): void {
    this.snackBar.open(message, 'Dismiss');
  }

  protected onCopied(copied: boolean): void {
    this.snackBar.open(copied ? 'SVG copied to clipboard' : 'Could not copy the SVG', undefined, {
      duration: 2500,
    });
  }
}

/** Cuts each `data:` URL short, saying how big it is, so a page can show the SVG around it. */
export function shortenDataUrls(svg: string): string {
  return svg.replace(
    /(href="data:[^,"]*,)([^"]{24})([^"]*)"/g,
    (_, start: string, kept: string, rest: string) =>
      `${start}${kept}… (${formatBytes(kept.length + rest.length)})"`,
  );
}

function formatBytes(bytes: number): string {
  return bytes < 1_000_000
    ? `${Math.round(bytes / 1000)} kB`
    : `${(bytes / 1_000_000).toFixed(1)} MB`;
}
