export interface KanbanTask {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** ISO timestamp of the last edit or move. Decides which copy wins when boards are merged. */
  readonly updatedAt: string;
}

export interface KanbanColumn {
  readonly id: string;
  readonly name: string;
  /** ISO timestamp of the last rename or move. Decides which copy wins when boards are merged. */
  readonly updatedAt: string;
  readonly tasks: readonly KanbanTask[];
}

/** The board is its columns, left to right. */
export type KanbanBoard = readonly KanbanColumn[];

export type TaskContent = Pick<KanbanTask, 'title' | 'description'>;

/** The timestamp given to items saved before timestamps existed, so any timestamped copy wins. */
export const NEVER_UPDATED = new Date(0).toISOString();

export function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function timestamp(): string {
  return new Date().toISOString();
}

/**
 * The starting columns. They have fixed ids and count as never updated, so fresh boards in
 * different browsers merge into one set of columns, and any edit to them wins.
 */
export function defaultBoard(): KanbanBoard {
  return [
    { id: 'todo', name: 'To do' },
    { id: 'in-progress', name: 'In progress' },
    { id: 'done', name: 'Done' },
  ].map((column) => ({ ...column, updatedAt: NEVER_UPDATED, tasks: [] }));
}

/**
 * Returns the board if `value` is a well-formed board (e.g. parsed from storage), otherwise `null`.
 * Missing timestamps become {@link NEVER_UPDATED}. Repeated column or task ids are rejected, since
 * ids are what boards are merged by.
 */
export function parseBoard(value: unknown): KanbanBoard | null {
  if (!Array.isArray(value) || !value.every(isColumn)) {
    return null;
  }
  const columnIds = value.map((column) => column.id);
  const taskIds = value.flatMap((column) => column.tasks.map((task) => task.id));
  if (new Set(columnIds).size !== columnIds.length || new Set(taskIds).size !== taskIds.length) {
    return null;
  }
  return value.map((column) => ({
    id: column.id,
    name: column.name,
    updatedAt: validTimestamp(column.updatedAt),
    tasks: column.tasks.map(({ id, title, description, updatedAt }) => ({
      id,
      title,
      description,
      updatedAt: validTimestamp(updatedAt),
    })),
  }));
}

function validTimestamp(value: unknown): string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
    ? new Date(value).toISOString()
    : NEVER_UPDATED;
}

function isColumn(value: unknown): value is KanbanColumn {
  const column = value as Partial<KanbanColumn> | null;
  return (
    typeof column?.id === 'string' &&
    typeof column.name === 'string' &&
    Array.isArray(column.tasks) &&
    column.tasks.every(isTask)
  );
}

function isTask(value: unknown): value is KanbanTask {
  const task = value as Partial<KanbanTask> | null;
  return (
    typeof task?.id === 'string' &&
    typeof task.title === 'string' &&
    typeof task.description === 'string'
  );
}

/** Returns a copy of `items` with the item at `from` moved to `to` (both clamped to the array). */
export function move<T>(items: readonly T[], from: number, to: number): T[] {
  const result = [...items];
  if (from < 0 || from >= result.length) {
    return result;
  }
  const [item] = result.splice(from, 1);
  result.splice(clamp(to, 0, result.length), 0, item);
  return result;
}

/** Returns a copy of `items` with `item` inserted at `index` (clamped to the array). */
export function insert<T>(items: readonly T[], item: T, index: number): T[] {
  const result = [...items];
  result.splice(clamp(index, 0, result.length), 0, item);
  return result;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** When each deleted column or task was deleted: id → ISO timestamp. */
export type Tombstones = Readonly<Record<string, string>>;

/** The board together with its deletions, which merges need to tell "deleted" from "not seen yet". */
export interface BoardState {
  readonly columns: KanbanBoard;
  readonly deleted: Tombstones;
}

/**
 * How long a deletion is remembered. A device that was offline for longer than this, and still
 * has a copy of an item deleted elsewhere, can bring that item back when it syncs.
 */
export const TOMBSTONE_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * Drops deletions recorded more than {@link TOMBSTONE_RETENTION_MS} before `now`. Returns
 * `deleted` itself when nothing is dropped, so unchanged state keeps its identity.
 */
export function pruneTombstones(deleted: Tombstones, now = Date.now()): Tombstones {
  const cutoff = now - TOMBSTONE_RETENTION_MS;
  const kept = Object.entries(deleted).filter(([, deletedAt]) => Date.parse(deletedAt) >= cutoff);
  return kept.length === Object.keys(deleted).length ? deleted : Object.fromEntries(kept);
}

/** Returns the tombstones in `value`, dropping malformed entries. */
export function parseTombstones(value: unknown): Tombstones {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).flatMap(([id, deletedAt]) =>
      typeof deletedAt === 'string' && !Number.isNaN(Date.parse(deletedAt))
        ? [[id, new Date(deletedAt).toISOString()]]
        : [],
    ),
  );
}

/** Reads a saved or synced board state. Also accepts a bare array of columns, the older format. */
export function parseBoardState(value: unknown): BoardState | null {
  if (Array.isArray(value)) {
    const columns = parseBoard(value);
    return columns && { columns, deleted: {} };
  }
  const state = value as Partial<BoardState> | null;
  const columns = parseBoard(state?.columns);
  return columns && { columns, deleted: parseTombstones(state?.deleted) };
}

/** Identifies an exported board file. */
export const BOARD_FILE_FORMAT = 'angular-sandbox.kanban';
export const BOARD_FILE_VERSION = 1;

export interface BoardFile extends BoardState {
  readonly format: typeof BOARD_FILE_FORMAT;
  readonly version: number;
  readonly exportedAt: string;
}

/** Serializes the board and its deletions as the JSON of an exported board file. */
export function serializeBoard(state: BoardState, exportedAt = new Date()): string {
  const file: BoardFile = {
    format: BOARD_FILE_FORMAT,
    version: BOARD_FILE_VERSION,
    exportedAt: exportedAt.toISOString(),
    columns: state.columns,
    deleted: state.deleted,
  };
  return JSON.stringify(file, null, 2);
}

/**
 * Reads the board from the text of an exported board file, or from a bare array of columns.
 * Returns `null` if the text is not a valid board. Files without deletions are fine.
 */
export function parseBoardFile(text: string): BoardState | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(value)) {
    const file = value as Partial<BoardFile> | null;
    if (
      file?.format !== BOARD_FILE_FORMAT ||
      typeof file.version !== 'number' ||
      file.version > BOARD_FILE_VERSION
    ) {
      return null;
    }
  }
  return parseBoardState(value);
}

export interface MergeResult {
  readonly state: BoardState;
  /** How many columns and tasks were added or updated from the incoming board. */
  readonly columns: number;
  readonly tasks: number;
  /** How many local columns and tasks were removed by deletions on the incoming side. */
  readonly removed: number;
  /** Whether the merge changed anything at all, including deletions of items not on the board. */
  readonly changed: boolean;
}

/**
 * Merges `incoming` into `local`, matching columns and tasks by id. For each one, the copy with
 * the newer `updatedAt` wins, including where it is: a winning incoming item is placed after the
 * item it follows in the incoming board (or first, if none of those are on the merged board), in
 * the column it is in there. Ties keep the local copy.
 *
 * Deletions are merged too: an item is removed if either side deleted it at or after its last
 * update. An item updated after it was deleted is kept, and so is a deleted column that holds a
 * task updated after the column was deleted, so no newer work is lost. Deletions older than
 * {@link TOMBSTONE_RETENTION_MS} are forgotten (see {@link pruneTombstones}).
 */
export function mergeBoards(
  local: BoardState,
  incoming: BoardState,
  now = Date.now(),
): MergeResult {
  // Old deletions are dropped on both sides while merging, so every device drops the same ones
  // and none of them saves them back to the others.
  const localDeleted = pruneTombstones(local.deleted, now);
  const deleted = mergeTombstones(localDeleted, pruneTombstones(incoming.deleted, now));
  const alive = (item: { id: string; updatedAt: string }) =>
    !(item.id in deleted) || Date.parse(item.updatedAt) > Date.parse(deleted[item.id]);
  /** A deleted column's deletion time, in the shape {@link isNewer} compares. */
  const deletion = (column: KanbanColumn) => ({ updatedAt: deleted[column.id] });

  const localTasks = new Map(local.columns.flatMap((c) => c.tasks.map((t) => [t.id, t] as const)));
  const columnWins = winners(local.columns, incoming.columns);
  const taskWins = new Set(
    incoming.columns.flatMap((column) =>
      column.tasks.filter((task) => isNewer(task, localTasks.get(task.id))).map((t) => t.id),
    ),
  );

  // Place the columns first, then put each column's tasks in place within the merged columns.
  const incomingColumns = new Map(incoming.columns.map((column) => [column.id, column]));
  const columns = mergeOrder(local.columns, incoming.columns, columnWins)
    .map((column) => {
      const kept = (local.columns.find((c) => c.id === column.id)?.tasks ?? []).filter(
        (task) => !taskWins.has(task.id),
      );
      const arriving = incomingColumns.get(column.id)?.tasks ?? [];
      return { ...column, tasks: mergeOrder(kept, arriving, taskWins).filter(alive) };
    })
    .filter(
      (column) => alive(column) || column.tasks.some((task) => isNewer(task, deletion(column))),
    );

  const ids = (board: KanbanBoard) =>
    new Set(board.flatMap((c) => [c.id, ...c.tasks.map((t) => t.id)]));
  const before = ids(local.columns);
  const after = ids(columns);
  const removed = [...before].filter((id) => !after.has(id) && id in deleted).length;
  const added = [...columnWins, ...taskWins].filter((id) => after.has(id));
  const changedDeletions = Object.keys(deleted).some((id) => deleted[id] !== localDeleted[id]);

  return {
    state: { columns, deleted },
    columns: added.filter((id) => columnWins.has(id)).length,
    tasks: added.filter((id) => taskWins.has(id)).length,
    removed,
    changed: added.length > 0 || removed > 0 || changedDeletions,
  };
}

/** The union of both sides' deletions, keeping the later time for an item deleted on both. */
export function mergeTombstones(local: Tombstones, incoming: Tombstones): Tombstones {
  const result: Record<string, string> = { ...local };
  for (const [id, deletedAt] of Object.entries(incoming)) {
    if (!(id in result) || Date.parse(deletedAt) > Date.parse(result[id])) {
      result[id] = deletedAt;
    }
  }
  return result;
}

/** The ids of incoming items that are new or newer than their local copy. */
function winners(local: readonly KanbanColumn[], incoming: readonly KanbanColumn[]): Set<string> {
  const localById = new Map(local.map((item) => [item.id, item]));
  return new Set(
    incoming.filter((item) => isNewer(item, localById.get(item.id))).map((item) => item.id),
  );
}

export function isNewer(
  item: { updatedAt: string },
  other: { updatedAt?: string } | undefined,
): boolean {
  return !other?.updatedAt || Date.parse(item.updatedAt) > Date.parse(other.updatedAt);
}

/**
 * Starts from the `local` order and moves or adds each incoming item whose id is in `wins` to
 * just after its nearest preceding incoming item that is already in the result.
 */
export function mergeOrder<T extends { id: string }>(
  local: readonly T[],
  incoming: readonly T[],
  wins: ReadonlySet<string>,
): T[] {
  const result = local.filter((item) => !wins.has(item.id));
  incoming.forEach((item, index) => {
    if (!wins.has(item.id)) {
      return;
    }
    let at = 0;
    for (let i = index - 1; i >= 0; i--) {
      const previous = result.findIndex((r) => r.id === incoming[i].id);
      if (previous !== -1) {
        at = previous + 1;
        break;
      }
    }
    result.splice(at, 0, item);
  });
  return result;
}
