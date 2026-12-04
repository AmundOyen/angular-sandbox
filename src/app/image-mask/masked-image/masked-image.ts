import { Component, computed, input } from '@angular/core';
import { Size } from '../../shape-core';
import { MaskMode } from '../mask';
import { maskClipPath, maskCrop, MaskValue } from '../mask-value';

/**
 * Shows an image through a mask: cropped so the masked area fills the element, or clipped in
 * place. Content inside the element is shown instead while the mask has no shape to crop to.
 */
@Component({
  selector: 'masked-image',
  styleUrl: './masked-image.scss',
  templateUrl: './masked-image.html',
})
export class MaskedImage {
  readonly src = input.required<string>();
  readonly alt = input('');
  /** The image's size in pixels, which the crop's aspect ratio is measured in. */
  readonly imageSize = input.required<Size>();
  readonly mask = input.required<MaskValue>();
  readonly mode = input<MaskMode>('crop');

  protected readonly crop = computed(() => maskCrop(this.mask(), this.imageSize()));
  protected readonly clipPath = computed(() => maskClipPath(this.mask(), this.imageSize()));
}
