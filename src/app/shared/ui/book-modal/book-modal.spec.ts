import { TestBed } from '@angular/core/testing';
import { BookModal } from './book-modal';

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

  it('validates required names and keeps radio and custom color semantics', async () => {
    await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
    const fixture = TestBed.createComponent(BookModal);
    const submitted = vi.fn();
    fixture.componentInstance.submitted.subscribe(submitted);
    await fixture.whenStable();
    fixture.nativeElement.querySelector('form').requestSubmit();
    await fixture.whenStable();
    expect(submitted).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Book name is required.');

    const icon = fixture.nativeElement.querySelector(
      'input[type="radio"][value="Wine"]',
    ) as HTMLInputElement;
    icon.click();
    const color = fixture.nativeElement.querySelector('#custom-book-color') as HTMLInputElement;
    color.value = '#abcdef';
    color.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(icon.checked).toBe(true);
    expect(fixture.componentInstance.model().color).toBe('#ABCDEF');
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
    expect((fixture.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(
      true,
    );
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

  it('restores focus to a fallback when the launcher is destroyed', async () => {
    await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
    const fixture = TestBed.createComponent(BookModal);
    await fixture.whenStable();
    fixture.destroy();
    expect(document.activeElement).toBe(document.body);
    expect(document.body.tabIndex).toBe(-1);
  });
});
