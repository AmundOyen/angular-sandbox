import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { KanbanColumn } from './kanban-board';
import { TaskDialog, TaskDialogData } from './task-dialog';

const columns: KanbanColumn[] = [
  { id: 'todo', name: 'To do', tasks: [] },
  { id: 'done', name: 'Done', tasks: [] },
];

describe('TaskDialog', () => {
  let close: ReturnType<typeof vi.fn>;

  async function render(data: TaskDialogData) {
    close = vi.fn();
    await TestBed.configureTestingModule({
      imports: [TaskDialog],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(TaskDialog);
    await fixture.whenStable();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  function submit(element: HTMLElement): void {
    element.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
  }

  it('hides the column field when adding a task', async () => {
    const { element } = await render({ column: columns[0], columns, task: null });
    expect(element.querySelector('select')).toBeNull();
  });

  it('hides the column field when there is only one column', async () => {
    const { element } = await render({
      column: columns[0],
      columns: [columns[0]],
      task: { title: 'Task', description: '' },
    });
    expect(element.querySelector('select')).toBeNull();
  });

  it('closes with the trimmed content and the chosen column', async () => {
    const { fixture, element } = await render({
      column: columns[0],
      columns,
      task: { title: 'Task', description: '' },
    });
    expect(element.querySelector('select')).not.toBeNull();

    fixture.componentInstance.form.setValue({
      title: '  Renamed ',
      description: ' Details ',
      columnId: 'done',
    });
    submit(element);

    expect(close).toHaveBeenCalledWith({
      title: 'Renamed',
      description: 'Details',
      columnId: 'done',
    });
  });

  it('does not close without a title', async () => {
    const { fixture, element } = await render({ column: columns[0], columns, task: null });
    fixture.componentInstance.form.controls.title.setValue('   ');
    submit(element);
    expect(close).not.toHaveBeenCalled();
  });
});
