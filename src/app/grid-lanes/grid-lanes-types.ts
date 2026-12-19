/**
 * How a `gridLanes` host is laid out:
 * - `auto`: with CSS `display: grid-lanes` where the browser supports it, otherwise with the
 *   JavaScript fallback.
 * - `native`: always with CSS, even where the browser doesn't support it (to compare).
 * - `fallback`: always with the JavaScript fallback.
 */
export type GridLanesMode = 'auto' | 'native' | 'fallback';

/** How a `gridLanes` host is being laid out right now. */
export type GridLanesRendering = 'native' | 'fallback';

/** The size of the lanes of a host that is `width` wide. */
export interface LaneGeometry {
  /** How many lanes there are. */
  count: number;
  /** How wide each lane is, in pixels. */
  width: number;
}

/** An item to place, as measured. */
export interface LaneItem {
  /** Its outer height, margins included, in pixels. */
  height: number;
  /** How many lanes it spans. */
  span: number;
}

/** Where an item goes, relative to the host's content box. */
export interface LanePlacement {
  /** The first lane it is in, from 0. */
  lane: number;
  /** How many lanes it spans, at most the number of lanes. */
  span: number;
  /** Its inline offset, in pixels. */
  x: number;
  /** Its block offset, in pixels. */
  y: number;
  /** Its outer width, margins included, in pixels. */
  width: number;
}

export interface LanesLayout {
  placements: LanePlacement[];
  /** The height of the content, in pixels. */
  height: number;
}
