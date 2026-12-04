import { CdkCopyToClipboard } from '@angular/cdk/clipboard';
import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  ImageMaskDesigner,
  MaskedImage,
  maskFromJson,
  MaskJsonError,
  maskToJson,
  maskValueCss,
} from '../../image-mask';
import { ImageMaskStore } from './image-mask-store';

@Component({
  imports: [
    CdkCopyToClipboard,
    ImageMaskDesigner,
    MaskedImage,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatProgressBarModule,
    MatTooltipModule,
  ],
  selector: 'app-image-mask',
  styleUrl: './image-mask.scss',
  templateUrl: './image-mask.html',
})
export class ImageMask {
  protected readonly store = inject(ImageMaskStore);
  private readonly snackBar = inject(MatSnackBar);
  private readonly document = inject(DOCUMENT);
  private readonly designer = viewChild(ImageMaskDesigner);

  protected readonly dragOver = signal(false);

  protected readonly free = computed(() => this.store.mask().shape === 'free');

  protected readonly css = computed(() => {
    const image = this.store.image();
    return image ? maskValueCss(this.store.mode(), this.store.mask(), image) : '';
  });

  protected onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Reset so choosing the same file again still fires a change event.
    input.value = '';
    if (file) {
      void this.store.open(file);
    }
  }

  /** Saves the mask as `<image name>.mask.json`. */
  protected exportMask(imageName: string): void {
    const blob = new Blob([maskToJson(this.store.mask())], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = this.document.createElement('a');
    link.href = url;
    link.download = `${imageName.replace(/\.[^.]*$/, '')}.mask.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  protected async onMaskSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Reset so choosing the same file again still fires a change event.
    input.value = '';
    if (!file) {
      return;
    }
    try {
      // Through the designer, so importing is a step that can be undone.
      this.designer()?.setMask(maskFromJson(await file.text()));
      this.snackBar.open(`Mask imported from "${file.name}"`, undefined, { duration: 2500 });
    } catch (error) {
      const reason = error instanceof MaskJsonError ? ` ${error.message}` : '';
      this.snackBar.open(`Could not import "${file.name}".${reason}`, 'Dismiss');
    }
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(false);
    const file = event.dataTransfer?.files[0];
    if (file) {
      void this.store.open(file);
    }
  }

  protected onCopied(copied: boolean): void {
    this.snackBar.open(copied ? 'CSS copied to clipboard' : 'Could not copy the CSS', undefined, {
      duration: 2500,
    });
  }
}
