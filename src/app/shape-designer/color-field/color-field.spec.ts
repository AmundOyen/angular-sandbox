import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ColorField, parseHexColor } from './color-field';

describe('parseHexColor', () => {
  it('reads #rgb and #rrggbb, with or without #, as lowercase #rrggbb', () => {
    expect(parseHexColor('#ABC')).toBe('#aabbcc');
    expect(parseHexColor('a1b2c3')).toBe('#a1b2c3');
    expect(parseHexColor(' #A1B2C3 ')).toBe('#a1b2c3');
  });

  it("is null for what isn't a hex colour", () => {
    expect(parseHexColor('red')).toBeNull();
    expect(parseHexColor('#abcd')).toBeNull();
    expect(parseHexColor('')).toBeNull();
  });
});

@Component({
  imports: [ColorField],
  template: `
    <app-color-field
      label="Fill"
      [value]="value()"
      [mixed]="mixed()"
      (changing)="onChanging($event)"
      (changed)="changed = changed + 1"
    />
  `,
})
class Host {
  readonly value = signal<string | null>('#123456');
  readonly mixed = signal(false);
  readonly changes: (string | null)[] = [];
  changed = 0;

  onChanging(color: string | null): void {
    this.changes.push(color);
    this.value.set(color);
  }
}

describe('ColorField', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let element: HTMLElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  const picker = () => element.querySelector('.swatch') as HTMLInputElement;
  const hex = () => element.querySelector('.hex') as HTMLInputElement;
  const none = () => element.querySelector('.none-toggle') as HTMLButtonElement;

  it('shows the colour in the picker and as hex', () => {
    expect(picker().value).toBe('#123456');
    expect(hex().value).toBe('#123456');
    expect(picker().getAttribute('aria-label')).toBe('Fill colour');
    expect(none().getAttribute('aria-pressed')).toBe('false');
  });

  it('follows the picker as it moves and commits when it closes', async () => {
    picker().value = '#ff0000';
    picker().dispatchEvent(new Event('input'));
    expect(host.changes).toEqual(['#ff0000']);
    expect(host.changed).toBe(0);

    picker().dispatchEvent(new Event('change'));
    expect(host.changed).toBe(1);
  });

  it('commits a typed hex code', async () => {
    hex().value = 'F00';
    hex().dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(host.changes).toEqual(['#ff0000']);
    expect(host.changed).toBe(1);
    expect(hex().value).toBe('#ff0000');
  });

  it('puts back the colour after typing something that is not one', async () => {
    hex().value = 'blue';
    hex().dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(host.changes).toEqual([]);
    expect(hex().value).toBe('#123456');
  });

  it('switches to no colour and back to the colour used before', async () => {
    none().click();
    await fixture.whenStable();

    expect(host.changes).toEqual([null]);
    expect(host.changed).toBe(1);
    expect(hex().value).toBe('');
    expect(hex().placeholder).toBe('None');
    expect(none().getAttribute('aria-pressed')).toBe('true');

    none().click();
    await fixture.whenStable();
    expect(host.changes).toEqual([null, '#123456']);
    expect(host.changed).toBe(2);
  });

  describe('for shapes of different colours', () => {
    beforeEach(async () => {
      host.mixed.set(true);
      await fixture.whenStable();
    });

    it('says they are mixed instead of showing a colour', () => {
      expect(hex().value).toBe('');
      expect(hex().placeholder).toBe('Mixed');
      expect(picker().classList).toContain('mixed');
      expect(none().getAttribute('aria-pressed')).toBe('false');
    });

    it('turns all of them to no colour', async () => {
      none().click();
      await fixture.whenStable();

      expect(host.changes).toEqual([null]);
      expect(host.changed).toBe(1);
    });

    it('gives all of them a typed colour, even the one shown before', async () => {
      hex().value = '#123456';
      hex().dispatchEvent(new Event('change'));
      await fixture.whenStable();

      expect(host.changes).toEqual(['#123456']);
      expect(host.changed).toBe(1);
      expect(hex().value).toBe('');
    });
  });
});
