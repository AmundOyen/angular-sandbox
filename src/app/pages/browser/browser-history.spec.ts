import { BrowserHistory, normalizeUrl } from './browser-history';

describe('normalizeUrl', () => {
  it('keeps absolute http and https URLs', () => {
    expect(normalizeUrl('https://example.com/a?b=1#c')).toBe('https://example.com/a?b=1#c');
    expect(normalizeUrl('http://example.com')).toBe('http://example.com/');
  });

  it('assumes https without a scheme', () => {
    expect(normalizeUrl('  example.com/path ')).toBe('https://example.com/path');
    expect(normalizeUrl('//example.com')).toBe('https://example.com/');
  });

  it('assumes http for localhost', () => {
    expect(normalizeUrl('localhost:4200')).toBe('http://localhost:4200/');
    expect(normalizeUrl('127.0.0.1/x')).toBe('http://127.0.0.1/x');
  });

  it('rejects blank input, invalid hosts and other schemes', () => {
    expect(normalizeUrl('   ')).toBeNull();
    expect(normalizeUrl('hello world')).toBeNull();
    expect(normalizeUrl('example.com/a b')).toBeNull();
    expect(normalizeUrl('javascript://%0Aalert(1)')).toBeNull();
    expect(normalizeUrl('ftp://example.com')).toBeNull();
    expect(normalizeUrl('file:///etc/passwd')).toBeNull();
  });
});

describe('BrowserHistory', () => {
  it('starts at the start page with nowhere to go', () => {
    const history = new BrowserHistory('https://a.test/');
    expect(history.current().url).toBe('https://a.test/');
    expect(history.canGoBack()).toBe(false);
    expect(history.canGoForward()).toBe(false);
  });

  it('goes back and forward between visited pages', () => {
    const history = new BrowserHistory('https://a.test/');
    history.navigate('https://b.test/');
    history.navigate('https://c.test/');

    history.back();
    history.back();
    expect(history.current().url).toBe('https://a.test/');
    expect(history.canGoBack()).toBe(false);
    history.back();
    expect(history.current().url).toBe('https://a.test/');

    history.forward();
    expect(history.current().url).toBe('https://b.test/');
    expect(history.canGoForward()).toBe(true);
  });

  it('drops the forward entries when navigating', () => {
    const history = new BrowserHistory('https://a.test/');
    history.navigate('https://b.test/');
    history.back();
    history.navigate('https://c.test/');
    expect(history.entries().map((entry) => entry.url)).toEqual([
      'https://a.test/',
      'https://c.test/',
    ]);
    expect(history.canGoForward()).toBe(false);
  });

  it('reloads the current page without adding an entry', () => {
    const history = new BrowserHistory('https://a.test/');
    const before = history.current();
    history.navigate('https://a.test/');
    expect(history.entries().length).toBe(1);
    expect(history.current()).not.toBe(before);
    expect(history.current().id).not.toBe(before.id);
  });

  it('reloads the current entry and keeps the forward entries', () => {
    const history = new BrowserHistory('https://a.test/');
    history.navigate('https://b.test/');
    history.back();
    const before = history.current();
    history.reload();
    expect(history.current().url).toBe('https://a.test/');
    expect(history.current().id).not.toBe(before.id);
    expect(history.canGoForward()).toBe(true);
  });
});
