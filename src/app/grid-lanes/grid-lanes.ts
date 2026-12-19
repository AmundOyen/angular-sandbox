import {
  DestroyRef,
  Directive,
  ElementRef,
  InjectionToken,
  afterRenderEffect,
  computed,
  inject,
  input,
  numberAttribute,
} from '@angular/core';

import { GridLanesMode, GridLanesRendering } from './grid-lanes-types';
import { laneGeometry, parseSpan, placeInLanes, supportsGridLanes } from './grid-lanes-layout';

/** Whether the browser supports `display: grid-lanes`. Replace it in tests. */
export const GRID_LANES_SUPPORTED = new InjectionToken<boolean>('GRID_LANES_SUPPORTED', {
  factory: supportsGridLanes,
});

/** The properties set on the host for CSS grid lanes. */
const NATIVE_HOST_PROPERTIES = [
  'display',
  'grid-template-columns',
  'column-gap',
  'row-gap',
  'flow-tolerance',
  'fit-tolerance',
] as const;

/** The properties set on each item by the fallback. */
const FALLBACK_ITEM_PROPERTIES = [
  'position',
  'box-sizing',
  'width',
  'inset-inline-start',
  'inset-block-start',
] as const;

/** `null` for an empty value, so `gridLanesCount=""` or a missing count means "fill with lanes". */
const optionalNumber = (value: unknown): number | null =>
  value === null || value === undefined || value === '' ? null : numberAttribute(value, 1);

/** How many lanes an element with `style` spans, from `grid-column` or its longhands. */
const spanOf = (style: CSSStyleDeclaration) =>
  parseSpan(style.gridColumnStart, style.gridColumnEnd, style.getPropertyValue('grid-column'));

const px = (value: string | undefined) => parseFloat(value ?? '') || 0;

/**
 * Lays out the children of any element as a masonry layout: in lanes (columns), each child
 * going where it ends up highest, in the order they come.
 *
 * Uses CSS `display: grid-lanes` where the browser supports it. Elsewhere, positions the
 * children itself, and lays them out again when the host or a child changes size, or when
 * children come or go. Either way, a child spans more lanes with `grid-column: span 2`.
 *
 * ```html
 * <ul gridLanes gridLanesMinWidth="240" gridLanesGap="16">
 *   @for (photo of photos(); track photo.id) {
 *     <li><img [src]="photo.url" alt="" /></li>
 *   }
 * </ul>
 * ```
 *
 * The fallback is made for horizontal writing modes, and right-to-left too.
 */
@Directive({
  selector: '[gridLanes]',
  exportAs: 'gridLanes',
})
export class GridLanes {
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;

  /** How many lanes there are. Leave it out to have as many as fit `minWidth`. */
  readonly count = input(null, { alias: 'gridLanesCount', transform: optionalNumber });
  /** The narrowest a lane can be, in pixels, when there is no `count`. */
  readonly minWidth = input(200, {
    alias: 'gridLanesMinWidth',
    transform: (value: unknown) => numberAttribute(value, 200),
  });
  /** The space between lanes, and between items in a lane unless `rowGap` is given, in pixels. */
  readonly gap = input(16, {
    alias: 'gridLanesGap',
    transform: (value: unknown) => numberAttribute(value, 16),
  });
  /** The space between items in a lane, in pixels. Defaults to `gap`. */
  readonly rowGap = input(null, { alias: 'gridLanesRowGap', transform: optionalNumber });
  /**
   * How much higher one lane may be than another and still count as equally high, in pixels.
   * Of lanes that are equally high, an item goes in the first. A larger tolerance keeps items
   * in their order across the lanes at the cost of a more ragged bottom edge.
   */
  readonly tolerance = input(16, {
    alias: 'gridLanesTolerance',
    transform: (value: unknown) => numberAttribute(value, 16),
  });
  readonly mode = input<GridLanesMode>('auto', { alias: 'gridLanesMode' });

  /** Whether the browser supports `display: grid-lanes`. */
  readonly supported = inject(GRID_LANES_SUPPORTED);
  /** How the host is laid out right now. */
  readonly rendering = computed<GridLanesRendering>(() =>
    this.mode() === 'native' || (this.mode() === 'auto' && this.supported) ? 'native' : 'fallback',
  );

  private resizeObserver?: ResizeObserver;
  private mutationObserver?: MutationObserver;
  private readonly observed = new WeakSet<Element>();
  /** What each child's layout depends on, besides its size: whether it shows, and its span. */
  private readonly placedAs = new WeakMap<Element, string>();
  private readonly positioned = new Set<HTMLElement>();
  private hostWidth = -1;
  private hostPositioned = false;
  private frame = 0;

  constructor() {
    afterRenderEffect(() => {
      const columnGap = this.gap();
      const rowGap = this.rowGap() ?? columnGap;
      const count = this.count();
      const minWidth = this.minWidth();
      const tolerance = this.tolerance();

      if (this.rendering() === 'native') {
        this.stopFallback();
        const style = this.host.style;
        style.setProperty('display', 'grid-lanes');
        style.setProperty(
          'grid-template-columns',
          count !== null
            ? `repeat(${Math.max(1, Math.floor(count))}, minmax(0px, 1fr))`
            : `repeat(auto-fill, minmax(min(${minWidth}px, 100%), 1fr))`,
        );
        style.setProperty('column-gap', `${columnGap}px`);
        style.setProperty('row-gap', `${rowGap}px`);
        // The tolerance's name isn't settled yet: Safari calls it `flow-tolerance`, Chrome
        // `fit-tolerance`. The browser takes the one it knows.
        style.setProperty('flow-tolerance', `${tolerance}px`);
        style.setProperty('fit-tolerance', `${tolerance}px`);
      } else {
        for (const property of NATIVE_HOST_PROPERTIES) {
          this.host.style.removeProperty(property);
        }
        this.startFallback();
        this.layout();
      }
    });

    inject(DestroyRef).onDestroy(() => this.disconnect());
  }

  /** Lays the children out again, e.g. after changing their content without changing their size. */
  relayout(): void {
    if (this.rendering() === 'fallback') {
      this.layout();
    }
  }

  private startFallback(): void {
    if (this.mutationObserver) {
      return;
    }
    // Children that come or go, or that are shown, hidden or made to span other lanes by a
    // change to their style or class: laid out at once, before the browser paints them.
    if (typeof MutationObserver !== 'undefined') {
      this.mutationObserver = new MutationObserver((records) => {
        const changed = records.some(
          (record) =>
            record.type === 'childList' ||
            this.placedAs.get(record.target as Element) !==
              this.placement(record.target as Element),
        );
        if (changed) {
          this.layout();
        }
      });
      this.mutationObserver.observe(this.host, { childList: true });
    }
    // The host's width, or a child's size, changing: laid out in the next frame. (Doing it in
    // the callback would resize what is observed in it, which the browser reports as a loop.)
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        const resized = entries.some((entry) => {
          if (entry.target !== this.host) {
            return true;
          }
          // The fallback sets the host's height itself; only its width matters.
          const width = entry.contentRect.width;
          const changed = width !== this.hostWidth;
          this.hostWidth = width;
          return changed;
        });
        if (resized && !this.frame) {
          this.frame = requestAnimationFrame(() => {
            this.frame = 0;
            this.layout();
          });
        }
      });
      this.resizeObserver.observe(this.host);
      this.observed.add(this.host);
    }
  }

  private disconnect(): void {
    this.mutationObserver?.disconnect();
    this.resizeObserver?.disconnect();
    this.mutationObserver = undefined;
    this.resizeObserver = undefined;
    if (this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
  }

  /** Stops the fallback and takes away the styles it set. */
  private stopFallback(): void {
    if (!this.mutationObserver && !this.positioned.size && !this.hostPositioned) {
      return;
    }
    this.disconnect();
    for (const item of this.positioned) {
      for (const property of FALLBACK_ITEM_PROPERTIES) {
        item.style.removeProperty(property);
      }
    }
    this.positioned.clear();
    this.host.style.removeProperty('height');
    if (this.hostPositioned) {
      this.host.style.removeProperty('position');
      this.hostPositioned = false;
    }
    this.hostWidth = -1;
  }

  private placement(element: Element): string {
    const style = getComputedStyle(element);
    return `${style.display} ${spanOf(style)}`;
  }

  private layout(): void {
    if (this.rendering() !== 'fallback') {
      return;
    }
    const host = this.host;
    const hostStyle = getComputedStyle(host);
    // The children are positioned in the host.
    if (!this.hostPositioned && (!hostStyle.position || hostStyle.position === 'static')) {
      host.style.setProperty('position', 'relative');
      this.hostPositioned = true;
    }
    const padding = {
      inlineStart: px(hostStyle.paddingInlineStart),
      inlineEnd: px(hostStyle.paddingInlineEnd),
      blockStart: px(hostStyle.paddingBlockStart),
      blockEnd: px(hostStyle.paddingBlockEnd),
    };

    const columnGap = this.gap();
    const rowGap = this.rowGap() ?? columnGap;
    const lanes = laneGeometry(
      host.clientWidth - padding.inlineStart - padding.inlineEnd,
      columnGap,
      {
        count: this.count(),
        minWidth: this.minWidth(),
      },
    );

    const children = [...host.children];
    for (const child of children) {
      const placedAs = this.placement(child);
      if (!this.placedAs.has(child)) {
        this.mutationObserver?.observe(child, {
          attributes: true,
          attributeFilter: ['style', 'class', 'hidden'],
        });
      }
      this.placedAs.set(child, placedAs);
    }
    const items = children.filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && getComputedStyle(child).display !== 'none',
    );
    // Forget children that have gone.
    for (const item of this.positioned) {
      if (item.parentElement !== host) {
        this.positioned.delete(item);
        this.resizeObserver?.unobserve(item);
        this.observed.delete(item);
      }
    }
    const styles = items.map((item) => getComputedStyle(item));
    const spans = styles.map((style) => Math.min(spanOf(style), lanes.count));

    // First size every item to its lanes, then measure them all, so the browser lays out once.
    items.forEach((item, i) => {
      const span = spans[i];
      const width = span * lanes.width + (span - 1) * columnGap;
      const margins = px(styles[i].marginInlineStart) + px(styles[i].marginInlineEnd);
      item.style.setProperty('position', 'absolute');
      item.style.setProperty('box-sizing', 'border-box');
      item.style.setProperty('width', `${Math.max(0, width - margins)}px`);
      this.positioned.add(item);
      if (this.resizeObserver && !this.observed.has(item)) {
        this.resizeObserver.observe(item);
        this.observed.add(item);
      }
    });
    const measured = items.map((item, i) => ({
      span: spans[i],
      height:
        item.getBoundingClientRect().height +
        px(styles[i].marginBlockStart) +
        px(styles[i].marginBlockEnd),
    }));

    const { placements, height } = placeInLanes(
      measured,
      lanes,
      { column: columnGap, row: rowGap },
      this.tolerance(),
    );
    placements.forEach(({ x, y }, i) => {
      items[i].style.setProperty('inset-inline-start', `${padding.inlineStart + x}px`);
      items[i].style.setProperty('inset-block-start', `${padding.blockStart + y}px`);
    });

    const borderBox = hostStyle.boxSizing === 'border-box';
    const extra = borderBox
      ? padding.blockStart +
        padding.blockEnd +
        px(hostStyle.borderBlockStartWidth) +
        px(hostStyle.borderBlockEndWidth)
      : 0;
    host.style.setProperty('height', `${height + extra}px`);
  }
}
