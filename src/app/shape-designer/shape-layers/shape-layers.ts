import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Size } from '../../shape-core';
import { Arrange, kindIcon, Shape } from '../drawing';
import { ShapeGraphics } from '../shape-graphics/shape-graphics';

/**
 * The shapes as a list of layers, top shape first, each with a thumbnail.
 *
 * Click a layer to select it, Ctrl- or Cmd-click to add it to the selection or take it out, and
 * Shift-click to select every layer from the one selected last. Drag a layer by its handle to
 * change the stacking order, and use the buttons above the list to arrange, duplicate or delete
 * the selected shapes. Double-click a layer or press F2 on it to rename it.
 */
@Component({
  selector: 'app-shape-layers',
  imports: [
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    NgTemplateOutlet,
    ShapeGraphics,
  ],
  templateUrl: './shape-layers.html',
  styleUrl: './shape-layers.scss',
})
export class ShapeLayers {
  /** Bottom first, as they are painted. */
  readonly shapes = input.required<readonly Shape[]>();
  /** The artboard's size in pixels and its colour, for the thumbnails. */
  readonly size = input.required<Size>();
  readonly background = input<string | null>(null);
  /** The ids of the selected shapes, the one selected last at the end. */
  readonly selected = model<readonly string[]>([]);

  /** A shape was dragged to a place in the painting order, 0 being the bottom. */
  readonly moveTo = output<{ id: string; index: number }>();
  readonly arrange = output<Arrange>();
  readonly duplicate = output<void>();
  readonly delete = output<void>();
  readonly rename = output<{ id: string; name: string }>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly kindIcon = kindIcon;
  protected readonly viewBox = computed(() => `0 0 ${this.size().width} ${this.size().height}`);

  /** Top first, as in most drawing tools. */
  protected readonly layers = computed(() => [...this.shapes()].reverse());

  protected readonly selectedIds = computed(() => new Set(this.selected()));

  /** The layer whose name is being edited. */
  protected readonly renaming = signal<string | null>(null);

  /**
   * What the selected shapes can still do: go up if one has a shape that isn't selected above
   * it, and down if one has one below it.
   */
  protected readonly position = computed(() => {
    const selected = this.selectedIds();
    const flags = this.shapes().map((shape) => selected.has(shape.id));
    const lowestSelected = flags.indexOf(true);
    if (lowestSelected === -1) {
      return null;
    }
    return {
      canRaise: flags.lastIndexOf(false) > lowestSelected,
      canLower: flags.lastIndexOf(true) > flags.indexOf(false) && flags.includes(false),
    };
  });

  protected onLayerClick(event: MouseEvent, id: string): void {
    const current = this.selected();
    if (event.ctrlKey || event.metaKey) {
      this.selected.set(current.includes(id) ? current.filter((x) => x !== id) : [...current, id]);
      return;
    }
    const order = this.layers().map((shape) => shape.id);
    const anchor = current[current.length - 1];
    if (event.shiftKey && anchor !== undefined && order.includes(anchor)) {
      const [from, to] = [order.indexOf(anchor), order.indexOf(id)].sort((a, b) => a - b);
      const range = order.slice(from, to + 1).filter((x) => x !== anchor);
      // The anchor stays last, so the next Shift-click extends from it again.
      this.selected.set([...range, anchor]);
      return;
    }
    this.selected.set([id]);
  }

  protected startRename(id: string): void {
    this.renaming.set(id);
    afterNextRender(
      () => {
        const field = this.element.nativeElement.querySelector<HTMLInputElement>('.layer-rename');
        field?.focus();
        field?.select();
      },
      { injector: this.injector },
    );
  }

  /** Keeps a new name that isn't blank; Enter and leaving the field both get here. */
  protected commitRename(shape: Shape, field: HTMLInputElement): void {
    if (this.renaming() !== shape.id) {
      return;
    }
    const name = field.value.trim();
    this.endRename(shape.id);
    if (name && name !== shape.name) {
      this.rename.emit({ id: shape.id, name });
    }
  }

  protected cancelRename(id: string): void {
    this.endRename(id);
  }

  protected drop(event: CdkDragDrop<Shape[]>): void {
    if (event.previousIndex === event.currentIndex) {
      return;
    }
    const layers = this.layers();
    const shape = layers[event.previousIndex];
    // The list is top first; the painting order is bottom first.
    this.moveTo.emit({ id: shape.id, index: layers.length - 1 - event.currentIndex });
  }

  /** Stops editing and puts the focus back on the layer, for the keyboard. */
  private endRename(id: string): void {
    this.renaming.set(null);
    afterNextRender(
      () =>
        this.element.nativeElement
          .querySelector<HTMLElement>(`[data-layer="${id}"] .layer-button`)
          ?.focus(),
      { injector: this.injector },
    );
  }
}
