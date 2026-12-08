import { CdkDropList } from '@angular/cdk/drag-drop';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';

import { AuthService } from '../../auth/auth';
import { DEFAULT_BOARD_ID } from './board-list';
import { Kanban } from './kanban';
import { KanbanStore } from './kanban-store';
import { FakeKanbanCloud, provideKanbanTesting } from './testing';
import { TaskDialogResult } from './task-dialog';

describe('Kanban', () => {
  let fixture: ComponentFixture<Kanban>;
  let element: HTMLElement;
  let store: KanbanStore;
  let dialogResult: TaskDialogResult | undefined;
  let dialogData: unknown;
  let snackBarAction: Subject<void>;
  let snackBarMessages: string[];
  let cloud: FakeKanbanCloud;

  beforeEach(async () => {
    localStorage.clear();
    dialogResult = undefined;
    snackBarAction = new Subject();
    snackBarMessages = [];
    cloud = new FakeKanbanCloud();
    await TestBed.configureTestingModule({
      imports: [Kanban],
      providers: [
        provideKanbanTesting(cloud),
        provideRouter([]),
        {
          provide: MatDialog,
          useValue: {
            open: (_: unknown, config: { data: unknown }) => {
              dialogData = config.data;
              return { afterClosed: () => of(dialogResult) };
            },
          },
        },
        {
          provide: MatSnackBar,
          useValue: {
            open: (message: string) => {
              snackBarMessages.push(message);
              return { onAction: () => snackBarAction };
            },
          },
        },
      ],
    }).compileComponents();

    await TestBed.inject(AuthService).init();
    fixture = TestBed.createComponent(Kanban);
    fixture.componentRef.setInput('boardId', DEFAULT_BOARD_ID);
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    store = fixture.componentInstance.store;
  });

  function columnNames(): string[] {
    return [...element.querySelectorAll('.column-name')].map((el) => el.textContent!.trim());
  }

  function column(index: number): HTMLElement {
    return element.querySelectorAll<HTMLElement>('.column')[index];
  }

  function taskTitles(index: number): string[] {
    return [...column(index).querySelectorAll('.task-title')].map((el) => el.textContent!.trim());
  }

  it('shows the sync status', async () => {
    const status = () => element.querySelector('.sync-status')!;
    expect(status().getAttribute('data-status')).toBe('connecting');

    cloud.board().emit(store.boardState());
    await fixture.whenStable();
    expect(status().getAttribute('data-status')).toBe('synced');
    expect(status().textContent).toContain('Saved to your account');
  });

  it('renders the three default columns', () => {
    expect(columnNames()).toEqual(['To do', 'In progress', 'Done']);
  });

  it('adds a column and focuses its name for editing', async () => {
    element.querySelector<HTMLButtonElement>('.add-column')!.click();
    await fixture.whenStable();

    const input = element.querySelector<HTMLInputElement>('.column-name-input')!;
    expect(document.activeElement).toBe(input);
    input.value = 'Review';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await fixture.whenStable();

    expect(columnNames()).toEqual(['To do', 'In progress', 'Done', 'Review']);
  });

  it('renames a column inline and keeps the old name when emptied or cancelled', async () => {
    const rename = async (value: string, key: string) => {
      column(0).querySelector<HTMLButtonElement>('.column-name button')!.click();
      await fixture.whenStable();
      const input = element.querySelector<HTMLInputElement>('.column-name-input')!;
      input.value = value;
      input.dispatchEvent(new KeyboardEvent('keydown', { key }));
      await fixture.whenStable();
    };

    await rename('Backlog', 'Enter');
    expect(columnNames()[0]).toBe('Backlog');
    await rename('   ', 'Enter');
    expect(columnNames()[0]).toBe('Backlog');
    await rename('Ignored', 'Escape');
    expect(columnNames()[0]).toBe('Backlog');
  });

  it('deletes a column and restores it on undo', async () => {
    column(1).querySelector<HTMLButtonElement>('.delete-column')!.click();
    await fixture.whenStable();
    expect(columnNames()).toEqual(['To do', 'Done']);

    snackBarAction.next();
    await fixture.whenStable();
    expect(columnNames()).toEqual(['To do', 'In progress', 'Done']);
  });

  it('clears a column and restores its tasks on undo', async () => {
    const [todo] = store.columns();
    store.addTask(todo.id, { title: 'A', description: '' });
    store.addTask(todo.id, { title: 'B', description: '' });
    await fixture.whenStable();

    column(0).querySelector<HTMLButtonElement>('.clear-column')!.click();
    await fixture.whenStable();
    expect(taskTitles(0)).toEqual([]);
    expect(columnNames()).toEqual(['To do', 'In progress', 'Done']);
    expect(snackBarMessages).toEqual(['Cleared 2 tasks from "To do"']);

    snackBarAction.next();
    await fixture.whenStable();
    expect(taskTitles(0)).toEqual(['A', 'B']);
  });

  it('disables the clear button for an empty column', () => {
    const button = column(0).querySelector<HTMLButtonElement>('.clear-column')!;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-label')).toBe('Remove all tasks from To do');
  });

  it('reorders columns on drop', async () => {
    fixture.debugElement
      .query(By.css('.board'))
      .injector.get(CdkDropList)
      .dropped.emit({ previousIndex: 0, currentIndex: 2 } as never);
    await fixture.whenStable();
    expect(columnNames()).toEqual(['In progress', 'Done', 'To do']);
  });

  it('adds a task from the dialog', async () => {
    dialogResult = { title: 'Write docs', description: 'README', columnId: 'ignored' };
    column(0).querySelector<HTMLButtonElement>('.add-task')!.click();
    await fixture.whenStable();

    expect(taskTitles(0)).toEqual(['Write docs']);
    expect(column(0).querySelector('.task-description')?.textContent).toBe('README');
  });

  it('does not add a task when the dialog is cancelled', async () => {
    column(0).querySelector<HTMLButtonElement>('.add-task')!.click();
    await fixture.whenStable();
    expect(taskTitles(0)).toEqual([]);
  });

  it('edits a task from the dialog', async () => {
    store.addTask(store.columns()[0].id, { title: 'Old', description: '' });
    await fixture.whenStable();

    const columns = store.columns();
    dialogResult = { title: 'New', description: '', columnId: columns[0].id };
    column(0).querySelector<HTMLButtonElement>('.task-body')!.click();
    await fixture.whenStable();
    expect(taskTitles(0)).toEqual(['New']);
    expect(dialogData).toEqual(expect.objectContaining({ column: columns[0], columns }));
  });

  it('moves an edited task to the end of the chosen column', async () => {
    const [todo, , done] = store.columns();
    store.addTask(todo.id, { title: 'Task', description: '' });
    store.addTask(done.id, { title: 'Existing', description: '' });
    await fixture.whenStable();

    dialogResult = { title: 'Task', description: '', columnId: done.id };
    column(0).querySelector<HTMLButtonElement>('.task-body')!.click();
    await fixture.whenStable();

    expect(taskTitles(0)).toEqual([]);
    expect(taskTitles(2)).toEqual(['Existing', 'Task']);
  });

  it('deletes a task and restores it on undo', async () => {
    store.addTask(store.columns()[0].id, { title: 'Task', description: '' });
    await fixture.whenStable();

    column(0).querySelector<HTMLButtonElement>('.delete-task')!.click();
    await fixture.whenStable();
    expect(taskTitles(0)).toEqual([]);

    snackBarAction.next();
    await fixture.whenStable();
    expect(taskTitles(0)).toEqual(['Task']);
  });

  it('moves a task to another column on drop', async () => {
    const [todo, inProgress] = store.columns();
    const task = store.addTask(todo.id, { title: 'Task', description: '' });
    await fixture.whenStable();

    const lists = fixture.debugElement.queryAll(By.css('.task-list'));
    lists[1].injector.get(CdkDropList).dropped.emit({
      item: { data: task },
      container: { data: inProgress },
      currentIndex: 0,
    } as never);
    await fixture.whenStable();

    expect(taskTitles(0)).toEqual([]);
    expect(taskTitles(1)).toEqual(['Task']);
  });

  describe('import and export', () => {
    afterEach(() => vi.restoreAllMocks());

    async function importText(text: string, name = 'board.json'): Promise<void> {
      const input = element.querySelector<HTMLInputElement>('input[type=file]')!;
      Object.defineProperty(input, 'files', {
        configurable: true,
        value: [new File([text], name, { type: 'application/json' })],
      });
      input.dispatchEvent(new Event('change'));
      await vi.waitFor(() => expect(snackBarMessages.length).toBeGreaterThan(0));
      await fixture.whenStable();
    }

    it('opens the file picker from the Import button', () => {
      const input = element.querySelector<HTMLInputElement>('input[type=file]')!;
      const click = vi.spyOn(input, 'click').mockImplementation(() => {});
      element.querySelector<HTMLButtonElement>('.import-board')!.click();
      expect(click).toHaveBeenCalled();
    });

    it('downloads the board as a JSON file', async () => {
      store.addTask(store.columns()[0].id, { title: 'Task', description: '' });
      let blob: Blob | undefined;
      URL.createObjectURL = vi.fn((value: Blob) => {
        blob = value;
        return 'blob:board';
      });
      URL.revokeObjectURL = vi.fn();
      let link: HTMLAnchorElement | undefined;
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        link = this;
      });

      element.querySelector<HTMLButtonElement>('.export-board')!.click();

      expect(link?.href).toBe('blob:board');
      expect(link?.download).toMatch(/^kanban-my-board-\d{4}-\d{2}-\d{2}\.json$/);
      const file = JSON.parse(await blob!.text());
      expect(file.format).toBe('angular-sandbox.kanban');
      expect(file.columns).toEqual(store.columns());
      expect(file.deleted).toEqual(store.boardState().deleted);
    });

    it('imports a board from a file and undoes the import', async () => {
      await importText(
        JSON.stringify({
          format: 'angular-sandbox.kanban',
          version: 1,
          columns: [
            { id: 'a', name: 'Ideas', tasks: [{ id: 't', title: 'Idea', description: '' }] },
          ],
        }),
      );
      // Merged in front of the default columns, as it has no predecessor in the file.
      expect(columnNames()).toEqual(['Ideas', 'To do', 'In progress', 'Done']);
      expect(taskTitles(0)).toEqual(['Idea']);
      expect(snackBarMessages).toEqual(['Imported 1 column and 1 task from "board.json"']);

      snackBarAction.next();
      await fixture.whenStable();
      expect(columnNames()).toEqual(['To do', 'In progress', 'Done']);
    });

    it('imports deletions from a file', async () => {
      const [todo] = store.columns();
      await importText(
        JSON.stringify({
          format: 'angular-sandbox.kanban',
          version: 1,
          columns: [],
          deleted: { [todo.id]: new Date().toISOString() },
        }),
      );
      expect(columnNames()).toEqual(['In progress', 'Done']);
      expect(snackBarMessages).toEqual(['Imported 1 deletion from "board.json"']);
    });

    it('reports a file that changes nothing', async () => {
      const text = JSON.stringify(store.columns());
      await importText(text);
      expect(snackBarMessages).toEqual(['The board already has everything in "board.json".']);
    });

    it('keeps the board and reports an invalid file', async () => {
      await importText('not json', 'notes.txt');
      expect(columnNames()).toEqual(['To do', 'In progress', 'Done']);
      expect(snackBarMessages).toEqual(['"notes.txt" is not a kanban board file.']);
    });
  });
});
