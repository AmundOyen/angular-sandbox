import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { FormField, form } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatSliderModule } from '@angular/material/slider';

import { GridLanes, GridLanesMode } from '../../grid-lanes';
import {
  ITEM_KINDS,
  LIMITS,
  LaneSizing,
  MAX_ITEMS,
  Playground,
  PlaygroundItemKind,
  SAMPLES,
  createItem,
  defaultPlayground,
  shuffle,
} from './playground';

/** A playground for the `gridLanes` directive: every setting, and items to add and change. */
@Component({
  selector: 'app-grid-lanes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormField,
    GridLanes,
    MatButtonModule,
    MatButtonToggleModule,
    MatCardModule,
    MatIconModule,
    MatSliderModule,
  ],
  templateUrl: './grid-lanes.html',
  styleUrl: './grid-lanes.scss',
})
export class GridLanesPage {
  protected readonly limits = LIMITS;
  protected readonly kinds = ITEM_KINDS;
  protected readonly maxItems = MAX_ITEMS;
  protected readonly samples = SAMPLES;
  protected readonly supportedText = 'Your browser supports CSS grid lanes.';
  protected readonly notSupportedText =
    "Your browser doesn't support CSS grid lanes yet, so the directive lays the items out itself.";
  protected readonly modeLabels: Record<GridLanesMode, string> = {
    auto: 'Automatic',
    native: 'CSS',
    fallback: 'Fallback',
  };
  protected readonly sizingLabels: Record<LaneSizing, string> = {
    fill: 'As many as fit',
    count: 'Fixed number',
  };
  protected readonly kindLabels: Record<PlaygroundItemKind, string> = {
    box: 'Box',
    text: 'Text',
    card: 'Card',
    picture: 'Picture',
  };
  protected readonly modes: readonly GridLanesMode[] = ['auto', 'native', 'fallback'];
  protected readonly sizings: readonly LaneSizing[] = ['fill', 'count'];

  private readonly model = signal<Playground>(defaultPlayground());
  protected readonly fields = form(this.model);

  protected readonly settings = computed(() => this.model().settings);
  protected readonly items = computed(() => this.model().items);

  /** The item being changed, by id. */
  protected readonly selectedId = signal<number | null>(null);
  /** Where the item being changed is in the list, or -1. */
  protected readonly selectedIndex = computed(() =>
    this.items().findIndex((item) => item.id === this.selectedId()),
  );

  protected select(id: number): void {
    this.selectedId.update((selected) => (selected === id ? null : id));
  }

  protected deselect(): void {
    this.selectedId.set(null);
  }

  protected add(): void {
    const item = createItem(this.items());
    this.model.update((model) => ({ ...model, items: [...model.items, item] }));
    this.selectedId.set(item.id);
  }

  protected remove(id: number): void {
    this.model.update((model) => ({
      ...model,
      items: model.items.filter((item) => item.id !== id),
    }));
    this.deselect();
  }

  protected shuffle(): void {
    this.model.update((model) => ({ ...model, items: shuffle(model.items) }));
  }

  protected reset(): void {
    this.model.set(defaultPlayground());
    this.deselect();
  }
}
