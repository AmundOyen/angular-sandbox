import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

import { SyncStatus } from './synced-state';

const SYNC_INFO: Record<SyncStatus, { icon: string; label: string }> = {
  connecting: { icon: 'cloud_sync', label: 'Connecting to your account…' },
  synced: { icon: 'cloud_done', label: 'Saved to your account' },
  saving: { icon: 'cloud_upload', label: 'Saving…' },
  error: { icon: 'cloud_off', label: 'Not synced. Changes are kept in this browser.' },
};

/** Shows whether the cloud has every change. */
@Component({
  selector: 'kanban-sync-status',
  imports: [MatIconModule, MatTooltipModule],
  template: `
    @let sync = info();
    <span class="sync-status" role="status" [attr.data-status]="status()" [matTooltip]="sync.label">
      <mat-icon aria-hidden="true">{{ sync.icon }}</mat-icon>
      <span class="sync-label">{{ sync.label }}</span>
    </span>
  `,
  styles: `
    .sync-status {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-label-large);

      mat-icon {
        font-size: 20px;
        width: 20px;
        height: 20px;
      }

      &[data-status='error'] {
        color: var(--mat-sys-error);
      }
    }
  `,
})
export class KanbanSyncStatus {
  readonly status = input.required<SyncStatus>();
  protected readonly info = computed(() => SYNC_INFO[this.status()]);
}
