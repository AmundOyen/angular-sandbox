export interface KanbanTask {
  readonly id: string;
  readonly title: string;
  readonly description: string;
}

export interface KanbanColumn {
  readonly id: string;
  readonly name: string;
  readonly tasks: readonly KanbanTask[];
}

/** The board is its columns, left to right. */
export type KanbanBoard = readonly KanbanColumn[];

export type TaskContent = Pick<KanbanTask, 'title' | 'description'>;

export function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function defaultBoard(): KanbanBoard {
  return ['To do', 'In progress', 'Done'].map((name) => ({ id: createId(), name, tasks: [] }));
}

/** Returns the board if `value` is a well-formed board (e.g. parsed from storage), otherwise `null`. */
export function parseBoard(value: unknown): KanbanBoard | null {
  if (!Array.isArray(value) || !value.every(isColumn)) {
    return null;
  }
  return value.map((column) => ({
    id: column.id,
    name: column.name,
    tasks: column.tasks.map(({ id, title, description }) => ({ id, title, description })),
  }));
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
 *
 * Columns and tasks get new ids, so a hand-edited file with repeated ids still works.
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
  return (
    parseBoard(value)?.map((column) => ({
      ...column,
      id: createId(),
      tasks: column.tasks.map((task) => ({ ...task, id: createId() })),
    })) ?? null
  );
}
