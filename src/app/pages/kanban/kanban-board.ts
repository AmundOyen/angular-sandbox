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
