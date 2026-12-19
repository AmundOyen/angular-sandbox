import { LaneGeometry, LaneItem, LanesLayout } from './grid-lanes-types';

/**
 * The lanes of a host whose content box is `width` wide, as CSS lays out
 * `grid-template-columns: repeat(count, 1fr)` when `count` is given, and otherwise
 * `repeat(auto-fill, minmax(min(minWidth, 100%), 1fr))`.
 */
export function laneGeometry(
  width: number,
  gap: number,
  sizing: { count: number | null; minWidth: number },
): LaneGeometry {
  const available = Math.max(0, width);
  const count =
    sizing.count !== null
      ? Math.max(1, Math.floor(sizing.count))
      : Math.max(1, Math.floor((available + gap) / (Math.max(1, sizing.minWidth) + gap)));
  return { count, width: Math.max(0, (available - gap * (count - 1)) / count) };
}

/**
 * Places `items`, in order, the way `display: grid-lanes` does: each item goes in the lanes
 * where it ends up highest. Lanes whose positions differ by no more than `tolerance` count as
 * equally high, and of those the item takes the first one after the item before it (starting
 * over from the first lane at the end), so items keep to their order across.
 */
export function placeInLanes(
  items: readonly LaneItem[],
  lanes: LaneGeometry,
  gaps: { column: number; row: number },
  tolerance: number,
): LanesLayout {
  // Where the next item in each lane would start.
  const ends = new Array<number>(lanes.count).fill(0);
  // The lane after the item placed last, where the search for a lane starts.
  let cursor = 0;
  const placements = items.map(({ height, span: wanted }) => {
    const span = Math.min(Math.max(1, Math.floor(wanted)), lanes.count);
    const starts = Array.from({ length: lanes.count - span + 1 }, (_, lane) =>
      Math.max(...ends.slice(lane, lane + span)),
    );
    const highest = Math.min(...starts);
    const from = cursor < starts.length ? cursor : 0;
    const order = [...starts.keys()].map((i) => (from + i) % starts.length);
    const lane = order.find((i) => starts[i] <= highest + tolerance)!;
    const y = starts[lane];
    cursor = lane + span;
    for (let i = lane; i < lane + span; i++) {
      ends[i] = y + height + gaps.row;
    }
    return {
      lane,
      span,
      x: lane * (lanes.width + gaps.column),
      y,
      width: span * lanes.width + (span - 1) * gaps.column,
    };
  });
  return {
    placements,
    height: items.length ? Math.max(0, Math.max(...ends) - gaps.row) : 0,
  };
}

/** The number of lanes in a `grid-column-start` or `grid-column-end` value such as `span 2`. */
export function parseSpan(...values: (string | null | undefined)[]): number {
  for (const value of values) {
    const match = /(?:^|\s)span\s+(\d+)|^(\d+)\s+span/.exec(value?.trim() ?? '');
    if (match) {
      return Math.max(1, Number(match[1] ?? match[2]));
    }
  }
  return 1;
}

/** Whether this browser lays out `display: grid-lanes` itself. */
export function supportsGridLanes(): boolean {
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
    ? CSS.supports('display', 'grid-lanes')
    : false;
}
