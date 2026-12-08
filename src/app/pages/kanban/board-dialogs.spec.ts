import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { BoardNameDialog, BoardNameDialogData } from './board-dialogs';

describe('BoardNameDialog', () => {
  let close: ReturnType<typeof vi.fn>;

  async function render(data: BoardNameDialogData) {
    close = vi.fn();
    await TestBed.configureTestingModule({
      imports: [BoardNameDialog],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(BoardNameDialog);
    await fixture.whenStable();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  const submit = (element: HTMLElement) =>
    element.querySelector<HTMLButtonElement>('button[type=submit]')!.click();

  it('asks for the name of a new board and closes with it, trimmed', async () => {
    const { fixture, element } = await render({ name: null });
    expect(element.querySelector('h2')?.textContent).toBe('New board');
    expect(element.querySelector('button[type=submit]')?.textContent?.trim()).toBe('Create');

    fixture.componentInstance.form.controls.name.setValue('  Work  ');
    submit(element);
    expect(close).toHaveBeenCalledWith('Work');
  });

  it('starts from the current name when renaming', async () => {
    const { fixture, element } = await render({ name: 'Work' });
    expect(element.querySelector('h2')?.textContent).toBe('Rename board');
    expect(fixture.componentInstance.form.controls.name.value).toBe('Work');
  });

  it('does not close with a blank name', async () => {
    const { fixture, element } = await render({ name: null });
    fixture.componentInstance.form.controls.name.setValue('   ');
    submit(element);
    await fixture.whenStable();
    expect(close).not.toHaveBeenCalled();
    expect(element.querySelector('mat-error')?.textContent).toContain('Enter a name');
  });
});
