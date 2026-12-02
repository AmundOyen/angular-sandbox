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

/** Identifies an exported board file. */
export const BOARD_FILE_FORMAT = 'angular-sandbox.kanban';
export const BOARD_FILE_VERSION = 1;

export interface BoardFile {
  readonly format: typeof BOARD_FILE_FORMAT;
  readonly version: number;
  readonly exportedAt: string;
  readonly columns: KanbanBoard;
}

/** Serializes the board as the JSON of an exported board file. */
export function serializeBoard(board: KanbanBoard, exportedAt = new Date()): string {
  const file: BoardFile = {
    format: BOARD_FILE_FORMAT,
    version: BOARD_FILE_VERSION,
    exportedAt: exportedAt.toISOString(),
    columns: board,
  };
  return JSON.stringify(file, null, 2);
}

/**
 * Reads the board from the text of an exported board file, or from a bare array of columns
 * (the format saved in `localStorage`). Returns `null` if the text is not a valid board.
 */
export function parseBoardFile(text: string): KanbanBoard | null {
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
    value = file.columns;
  }
  return parseBoard(value);
}

export interface MergeResult {
  readonly board: KanbanBoard;
  /** How many columns and tasks were added or updated from the incoming board. */
  readonly columns: number;
  readonly tasks: number;
}

/**
 * Merges `incoming` into `local`, matching columns and tasks by id. For each one, the copy with
 * the newer `updatedAt` wins, including where it is: a winning incoming item is placed after the
 * item it follows in the incoming board (or first, if none of those are on the merged board), in
 * the column it is in there. Ties keep the local copy.
 *
 * Items found on only one side are kept, so a delete on one side is undone by a merge with a
 * board that still has the item.
 */
export function mergeBoards(local: KanbanBoard, incoming: KanbanBoard): MergeResult {
  const localTasks = new Map(local.flatMap((c) => c.tasks.map((t) => [t.id, t] as const)));
  const columnWins = winners(local, incoming);
  const taskWins = new Set(
    incoming.flatMap((column) =>
      column.tasks.filter((task) => isNewer(task, localTasks.get(task.id))).map((t) => t.id),
    ),
  );

  // Place the columns first, then put each column's tasks in place within the merged columns.
  const columns = mergeOrder(local, incoming, columnWins);
  const incomingColumns = new Map(incoming.map((column) => [column.id, column]));
  const board = columns.map((column) => {
    const kept = (local.find((c) => c.id === column.id)?.tasks ?? []).filter(
      (task) => !taskWins.has(task.id),
    );
    const arriving = incomingColumns.get(column.id)?.tasks ?? [];
    return { ...column, tasks: mergeOrder(kept, arriving, taskWins) };
  });

  return { board, columns: columnWins.size, tasks: taskWins.size };
}

/** The ids of incoming items that are new or newer than their local copy. */
function winners(local: readonly KanbanColumn[], incoming: readonly KanbanColumn[]): Set<string> {
  const localById = new Map(local.map((item) => [item.id, item]));
  return new Set(
    incoming.filter((item) => isNewer(item, localById.get(item.id))).map((item) => item.id),
  );
}

function isNewer(item: { updatedAt: string }, other: { updatedAt: string } | undefined): boolean {
  return !other || Date.parse(item.updatedAt) > Date.parse(other.updatedAt);
}

/**
 * Starts from the `local` order and moves or adds each incoming item whose id is in `wins` to
 * just after its nearest preceding incoming item that is already in the result.
 */
function mergeOrder<T extends { id: string }>(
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
