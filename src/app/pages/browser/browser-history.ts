import { computed, signal, WritableSignal } from '@angular/core';

/** One page in the browser's history. Each visit gets a new `id`, so revisiting a URL reloads it. */
export interface HistoryEntry {
  readonly id: number;
  readonly url: string;
}

/**
 * Turns what was typed in the address bar into an absolute `http:` or `https:` URL, or returns
 * `null` if it is blank, contains spaces, is not a valid URL or uses another scheme (such as `javascript:`).
 * Without a scheme, `https://` is assumed, except for `localhost` and `127.0.0.1`, which get `http://`.
 */
export function normalizeUrl(input: string): string | null {
  const text = input.trim();
  // Browsers' URL parsers differ on spaces (Chromium encodes them in the host), so reject them.
  if (!text || /\s/.test(text)) {
    return null;
  }
  let candidate = text;
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(text)) {
    const local = /^(localhost|127\.0\.0\.1)([:/?#]|$)/i.test(text);
    candidate = `${local ? 'http' : 'https'}://${text.replace(/^\/\//, '')}`;
  }
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
}

/**
 * The browser's own back/forward list. Navigating to a new URL drops the entries ahead of the current one, like
 * a real browser. Pages the user opens by clicking links inside the frame are not recorded: a
 * cross-origin frame does not reveal its URL.
 */
export class BrowserHistory {
  private nextId = 0;
  private readonly state: WritableSignal<{ entries: readonly HistoryEntry[]; index: number }>;

  readonly entries = computed(() => this.state().entries);
  readonly index = computed(() => this.state().index);
  readonly current = computed(() => this.entries()[this.index()]);
  readonly canGoBack = computed(() => this.index() > 0);
  readonly canGoForward = computed(() => this.index() < this.entries().length - 1);

  constructor(startUrl: string) {
    this.state = signal({ entries: [this.entry(startUrl)], index: 0 });
  }

  /**
   * Opens `url` as a new entry, dropping the entries ahead of the current one. Opening the current
   * URL again reloads it instead, without changing the list.
   */
  navigate(url: string): void {
    this.state.update(({ entries, index }) => {
      if (entries[index].url === url) {
        // A reload, like a browser's: the entries ahead of the current one are kept.
        const reloaded = this.entry(url);
        return { entries: entries.map((entry, i) => (i === index ? reloaded : entry)), index };
      }
      return { entries: [...entries.slice(0, index + 1), this.entry(url)], index: index + 1 };
    });
  }

  /** Loads the current entry again, without adding an entry. */
  reload(): void {
    this.navigate(this.current().url);
  }

  back(): void {
    if (this.canGoBack()) {
      this.state.update((state) => ({ ...state, index: state.index - 1 }));
    }
  }

  forward(): void {
    if (this.canGoForward()) {
      this.state.update((state) => ({ ...state, index: state.index + 1 }));
    }
  }

  private entry(url: string): HistoryEntry {
    return { id: this.nextId++, url };
  }
}
