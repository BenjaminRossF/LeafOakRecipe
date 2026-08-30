import { TestBed } from '@angular/core/testing';
import { BookModal } from './book-modal';

function cssColor(hex: string): string {
  const channels = [0, 2, 4].map((offset) =>
    Number.parseInt(hex.slice(offset + 1, offset + 3), 16),
  );
  return `rgb(${channels.join(', ')})`;
}

describe('BookModal', () => {
  it('renders the dialog controls and emits normalized submitted values', async () => {
    await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
    const fixture = TestBed.createComponent(BookModal);
    const submitted = vi.fn();
    fixture.componentInstance.submitted.subscribe(submitted);
    await fixture.whenStable();
    const name = fixture.nativeElement.querySelector('#book-name') as HTMLInputElement;
    expect(document.activeElement).toBe(name);
    name.value = 'Supper';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.nativeElement.querySelector('form').requestSubmit();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelectorAll('input[type="radio"]').length).toBe(20);
    expect(submitted).toHaveBeenCalledWith({
      bookName: 'Supper',
      icon: 'Utensils',
      color: '#3F5C45',
    });
  });

  it('validates required names and updates icon and color through their user-facing tiles', async () => {
    await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
    const fixture = TestBed.createComponent(BookModal);
    const submitted = vi.fn();
    fixture.componentInstance.submitted.subscribe(submitted);
    await fixture.whenStable();
    fixture.nativeElement.querySelector('form').requestSubmit();
    await fixture.whenStable();
    expect(submitted).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Book name is required.');

    const iconLabel = [...fixture.nativeElement.querySelectorAll('label')].find(
      (label) => label.getAttribute('for') === 'book-icon-0',
    ) as HTMLLabelElement;
    iconLabel.click();
    const color = fixture.nativeElement.querySelector('#custom-book-color') as HTMLInputElement;
    color.value = '#abcdef';
    color.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    const icon = fixture.nativeElement.querySelector(
      'input[type="radio"][value="Wine"]',
    ) as HTMLInputElement;
    expect(icon.checked).toBe(true);
    expect(fixture.componentInstance.model().icon).toBe('Wine');
    expect(fixture.componentInstance.model().color).toBe('#ABCDEF');
    const preview = fixture.nativeElement.querySelector(
      '[data-test="book-preview"]',
    ) as HTMLElement;
    expect(preview.style.backgroundColor).toBe('rgb(171, 205, 239)');
    expect(preview.style.color).toBe('rgb(0, 0, 0)');
  });

  it('renders the ten preset colors in order and selects Blue and Orange by label', async () => {
    await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
    const fixture = TestBed.createComponent(BookModal);
    await fixture.whenStable();
    const colorInputs = [
      ...fixture.nativeElement.querySelectorAll('fieldset:nth-of-type(2) input[type="radio"]'),
    ] as HTMLInputElement[];
    const colorLabels = colorInputs.map((input) =>
      fixture.nativeElement.querySelector(`label[for="${input.id}"]`),
    );
    expect(colorInputs).toHaveLength(10);
    expect(colorInputs.every((input) => input.id.startsWith('book-color-'))).toBe(true);
    expect(colorInputs.map((input) => input.value)).toEqual([
      '#FAF8F5',
      '#F0EBE3',
      '#2C2416',
      '#3F5C45',
      '#2A3D30',
      '#A8B5A0',
      '#5B8A62',
      '#2F5D8C',
      '#B4532A',
      '#FFFCF8',
    ]);
    expect(colorInputs.map((input) => input.getAttribute('aria-label'))).toEqual([
      'Cream',
      'Cream deep',
      'Ink',
      'Moss',
      'Moss deep',
      'Sage',
      'Leaf',
      'Blue',
      'Orange',
      'Surface',
    ]);
    expect(fixture.nativeElement.querySelector('#custom-book-color')).not.toBeNull();

    colorLabels[7]?.click();
    await fixture.whenStable();
    expect(colorInputs[7].checked).toBe(true);
    expect(fixture.componentInstance.model().color).toBe('#2F5D8C');
    expect(
      (fixture.nativeElement.querySelector('[data-test="book-preview"]') as HTMLElement).style
        .backgroundColor,
    ).toBe('rgb(47, 93, 140)');
    expect(
      (fixture.nativeElement.querySelector('[data-test="book-preview"]') as HTMLElement).style
        .color,
    ).toBe('rgb(255, 255, 255)');
    colorLabels[8]?.click();
    await fixture.whenStable();
    expect(colorInputs[8].checked).toBe(true);
    expect(fixture.componentInstance.model().color).toBe('#B4532A');
    expect(
      (fixture.nativeElement.querySelector('[data-test="book-preview"]') as HTMLElement).style
        .backgroundColor,
    ).toBe('rgb(180, 83, 42)');
    expect(
      (fixture.nativeElement.querySelector('[data-test="book-preview"]') as HTMLElement).style
        .color,
    ).toBe('rgb(255, 255, 255)');
  });

  it.each([
    ['#FAF8F5', '#000000'],
    ['#FFFCF8', '#000000'],
    ['#2C2416', '#FFFFFF'],
    ['#2F5D8C', '#FFFFFF'],
    ['#B4532A', '#FFFFFF'],
    ['#abcdef', '#000000'],
  ])('updates preview background and foreground for %s', async (color, foreground) => {
    await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
    const fixture = TestBed.createComponent(BookModal);
    fixture.componentRef.setInput('initialValue', {
      bookName: '',
      icon: 'Utensils',
      color,
    });
    await fixture.whenStable();
    const preview = fixture.nativeElement.querySelector(
      '[data-test="book-preview"]',
    ) as HTMLElement;
    expect(preview.style.backgroundColor).toBe(cssColor(color));
    expect(preview.style.color).toBe(cssColor(foreground));
  });

  it('keeps hidden radios focusable and exposes tile focus styling', async () => {
    await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
    const fixture = TestBed.createComponent(BookModal);
    await fixture.whenStable();
    const icon = fixture.nativeElement.querySelector('input[type="radio"]') as HTMLInputElement;
    const labels = fixture.nativeElement.querySelectorAll('fieldset label');
    expect(icon.tabIndex).toBe(0);
    expect(labels[0].getAttribute('for')).toBe('book-icon-0');
    expect(labels[1].getAttribute('for')).toBe('book-icon-1');
  });

  it('accepts 256 trimmed characters without truncating the input', async () => {
    await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
    const fixture = TestBed.createComponent(BookModal);
    const submitted = vi.fn();
    fixture.componentInstance.submitted.subscribe(submitted);
    await fixture.whenStable();
    const value = `  ${'a'.repeat(256)}  `;
    const name = fixture.nativeElement.querySelector('#book-name') as HTMLInputElement;
    name.value = value;
    name.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(fixture.componentInstance.model().bookName).toBe(value);
    fixture.nativeElement.querySelector('form').requestSubmit();
    await fixture.whenStable();
    expect(submitted).toHaveBeenCalledWith({
      bookName: 'a'.repeat(256),
      icon: 'Utensils',
      color: '#3F5C45',
    });
  });

  it('rejects 257 trimmed characters with inline validation', async () => {
    await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
    const fixture = TestBed.createComponent(BookModal);
    const submitted = vi.fn();
    fixture.componentInstance.submitted.subscribe(submitted);
    await fixture.whenStable();
    const name = fixture.nativeElement.querySelector('#book-name') as HTMLInputElement;
    name.value = `  ${'a'.repeat(257)}  `;
    name.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    fixture.nativeElement.querySelector('form').requestSubmit();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(
      'Book names can be at most 256 characters.',
    );
    expect(
      (fixture.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(submitted).not.toHaveBeenCalled();
  });

  it('locks and restores document background, scroll, and launcher focus', async () => {
    const launcher = document.createElement('button');
    launcher.id = 'modal-launcher';
    document.body.append(launcher);
    const background = document.createElement('div');
    background.inert = false;
    background.tabIndex = 0;
    document.body.append(background);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'scroll';
    launcher.focus();
    try {
      await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
      const fixture = TestBed.createComponent(BookModal);
      await fixture.whenStable();
      expect(document.body.style.overflow).toBe('hidden');
      expect(background.inert).toBe(true);
      fixture.componentRef.setInput('open', false);
      await fixture.whenStable();
      expect(document.body.style.overflow).toBe('scroll');
      expect(background.inert).toBe(false);
      expect(document.activeElement).toBe(launcher);
    } finally {
      document.body.style.overflow = originalOverflow;
      launcher.remove();
      background.remove();
    }
  });

  it('traps focus and emits cancel for Escape and outside pointer dismissal', async () => {
    await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
    const fixture = TestBed.createComponent(BookModal);
    const cancelled = vi.fn();
    fixture.componentInstance.cancelled.subscribe(cancelled);
    await fixture.whenStable();
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement;
    const focusable = [
      ...dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])'),
    ];
    focusable.at(-1)?.focus();
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(focusable[0]);
    fixture.componentInstance.onEscape();
    fixture.componentInstance.onDocumentPointerDown(
      new PointerEvent('pointerdown', { bubbles: true }),
    );
    expect(cancelled).toHaveBeenCalledTimes(2);
  });

  it('traps naturally focusable links, selects, and textareas', async () => {
    await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
    const fixture = TestBed.createComponent(BookModal);
    await fixture.whenStable();
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement;
    dialog.insertAdjacentHTML(
      'beforeend',
      '<a href="/recipes">Recipes</a><select><option>One</option></select><textarea></textarea>',
    );
    const focusable = [...dialog.querySelectorAll<HTMLElement>('a, select, textarea')];
    focusable.at(-1)?.focus();
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(dialog.querySelector('button'));
  });

  it('handles close, Escape, and outside dismissal through real DOM interaction', async () => {
    await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
    const fixture = TestBed.createComponent(BookModal);
    const cancelled = vi.fn();
    fixture.componentInstance.cancelled.subscribe(cancelled);
    await fixture.whenStable();
    (
      fixture.nativeElement.querySelector('[data-test="book-modal-close"]') as HTMLButtonElement
    ).click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(cancelled).toHaveBeenCalledTimes(3);
  });

  it('passes Escape through the document handler and stops later document listeners', async () => {
    await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
    const fixture = TestBed.createComponent(BookModal);
    const cancelled = vi.fn();
    const laterListener = vi.fn();
    fixture.componentInstance.cancelled.subscribe(cancelled);
    document.addEventListener('keydown', laterListener);
    try {
      await fixture.whenStable();
      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      document.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(cancelled).toHaveBeenCalledOnce();
      expect(laterListener).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', laterListener);
    }
  });

  it('restores focus to a fallback when the launcher is destroyed', async () => {
    await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
    const fixture = TestBed.createComponent(BookModal);
    await fixture.whenStable();
    fixture.destroy();
    expect(document.activeElement).toBe(document.body);
    expect(document.body.tabIndex).toBe(-1);
  });

  it('does not restore focus to an origin inside an inert ancestor', async () => {
    const shell = document.createElement('div');
    const launcher = document.createElement('button');
    shell.inert = true;
    shell.append(launcher);
    document.body.append(shell);
    try {
      await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
      const fixture = TestBed.createComponent(BookModal);
      fixture.componentRef.setInput('focusOrigin', launcher);
      await fixture.whenStable();
      fixture.destroy();
      expect(document.activeElement).not.toBe(launcher);
      expect(document.activeElement).toBe(document.body);
    } finally {
      shell.remove();
    }
  });
});
