import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FreePath, pathFromRect } from '../free-path';
import { NodeToolbar } from './node-toolbar';

@Component({
  imports: [NodeToolbar],
  template: `<app-node-toolbar
    [(path)]="path"
    [(selected)]="selected"
    [size]="{ width: 800, height: 400 }"
    (edited)="edits.push($event)"
  />`,
})
class Host {
  readonly path = signal<FreePath>(pathFromRect({ x: 10, y: 10, width: 80, height: 80 }));
  readonly selected = signal<number | null>(null);
  readonly edits: FreePath[] = [];
}

describe('NodeToolbar', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let element: HTMLElement;

  const tools = () => element.querySelector('.node-tools') as HTMLElement;
  const toggle = (label: string) =>
    Array.from(element.querySelectorAll<HTMLButtonElement>('mat-button-toggle button')).find((b) =>
      b.textContent?.includes(label),
    )!;
  const button = (label: string) =>
    Array.from(element.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes(label) || b.getAttribute('aria-label') === label,
    );

  async function select(index: number | null): Promise<void> {
    host.selected.set(index);
    await fixture.whenStable();
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  it('keeps its space but is empty and hidden until a node is selected', async () => {
    expect(tools().classList).toContain('hidden');
    expect(tools().getAttribute('aria-hidden')).toBe('true');
    expect(button('Delete node')).toBeUndefined();

    await select(2);
    expect(tools().classList).not.toContain('hidden');
    expect(tools().getAttribute('aria-label')).toBe('Node 3 of 4');
  });

  it('changes the node type as one undo step each, measuring radii in pixels', async () => {
    await select(1);
    toggle('Rounded').click();
    await fixture.whenStable();
    // A quarter of the shorter neighbouring line: 320 px of the 800 × 400 area.
    expect(host.path().nodes[1]).toMatchObject({ smooth: false, radius: 80 });
    expect(element.querySelector('app-slider-field')).toBeTruthy();

    toggle('Smooth').click();
    await fixture.whenStable();
    expect(host.path().nodes[1].smooth).toBe(true);
    expect(element.textContent).toContain('Mirror handles');
    expect(host.edits).toHaveLength(2);
    expect(host.edits[1].nodes[1].radius).toBe(80);
  });

  it('records a whole radius slide as one edit', async () => {
    await select(1);
    toggle('Rounded').click();
    await fixture.whenStable();
    const slider = element.querySelector('input[type="range"]') as HTMLInputElement;
    for (const value of ['90', '100']) {
      slider.value = value;
      slider.dispatchEvent(new Event('input'));
    }
    slider.dispatchEvent(new Event('change'));
    expect(host.path().nodes[1].radius).toBe(100);
    expect(host.edits).toHaveLength(2);
    expect(host.edits[1].nodes[1].radius).toBe(80);
  });

  it('deletes the selected node and clears the selection, but not below three', async () => {
    await select(1);
    button('Delete node')!.click();
    await fixture.whenStable();
    expect(host.path().nodes).toHaveLength(3);
    expect(host.selected()).toBeNull();

    await select(0);
    expect(button('Delete node')!.disabled).toBe(true);
  });

  it('closes an open shape from its first node', async () => {
    host.path.update((path) => ({ ...path, closed: false }));
    await select(1);
    expect(button('Close shape')).toBeUndefined();
    await select(0);
    button('Close shape')!.click();
    expect(host.path().closed).toBe(true);
  });
});
