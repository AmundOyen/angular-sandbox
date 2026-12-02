import { CdkDropList } from '@angular/cdk/drag-drop';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { of, Subject } from 'rxjs';

import { Kanban } from './kanban';
import { KanbanStore } from './kanban-store';
import { TaskDialogResult } from './task-dialog';

describe('Kanban', () => {
  let fixture: ComponentFixture<Kanban>;
  let element: HTMLElement;
  let store: KanbanStore;
  let dialogResult: TaskDialogResult | undefined;
  let dialogData: unknown;
  let snackBarAction: Subject<void>;

  beforeEach(async () => {
    localStorage.clear();
    dialogResult = undefined;
    snackBarAction = new Subject();
    await TestBed.configureTestingModule({
      imports: [Kanban],
      providers: [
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
          useValue: { open: () => ({ onAction: () => snackBarAction }) },
        },
      ],
    }).compileComponents();

    store = TestBed.inject(KanbanStore);
    fixture = TestBed.createComponent(Kanban);
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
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
});
