import { afterRenderEffect, Component, effect, ElementRef, viewChild } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  ReactiveFormsModule,
  ValidationErrors,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';

import { BrowserHistory, normalizeUrl } from './browser-history';

export const START_PAGE = 'https://example.com/';

/** A blank address is allowed (submitting it does nothing); anything else must be a web address. */
function webAddress(control: AbstractControl<string>): ValidationErrors | null {
  return !control.value.trim() || normalizeUrl(control.value) ? null : { webAddress: true };
}

@Component({
  imports: [
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatTooltipModule,
    ReactiveFormsModule,
  ],
  selector: 'app-browser',
  styleUrl: './browser.scss',
  templateUrl: './browser.html',
})
export class Browser {
  protected readonly history = new BrowserHistory(START_PAGE);
  protected readonly address = new FormControl('', {
    nonNullable: true,
    validators: webAddress,
  });

  private readonly frame = viewChild.required<ElementRef<HTMLIFrameElement>>('frame');

  constructor() {
    // The address bar shows the current page whenever it changes (navigate, back, forward).
    effect(() => this.address.reset(this.history.current().url));

    // `location.replace` loads the page without adding an entry to the tab's own history, so the
    // browser's back button keeps moving between the app's pages instead of the frame's.
    afterRenderEffect(() => {
      const { url } = this.history.current();
      this.frame().nativeElement.contentWindow?.location.replace(url);
    });
  }

  protected go(event: Event): void {
    event.preventDefault();
    const url = normalizeUrl(this.address.value);
    if (url) {
      this.history.navigate(url);
    } else if (this.address.value.trim()) {
      this.address.markAsTouched();
    } else {
      this.revert();
    }
  }

  /** Puts the current page's address back in the address bar, like Escape in a browser. */
  protected revert(): void {
    this.address.reset(this.history.current().url);
  }
}
