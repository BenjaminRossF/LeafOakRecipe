import { TestBed } from '@angular/core/testing';
import { BookPicker } from './book-picker';
import { Book } from '@app/core/models/book';

const book: Book = {
  id: 'b1',
  userId: 'u1',
  bookName: 'Meals',
  normalizedBookName: 'meals',
  icon: 'Soup',
  color: '#3F5C45',
  status: 'ACTIVE',
};

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('BookPicker', () => {
  it('opens a labelled non-modal popover and emits multi-select intent', async () => {
    await TestBed.configureTestingModule({ imports: [BookPicker] }).compileComponents();
    const fixture = TestBed.createComponent(BookPicker);
    fixture.componentRef.setInput('books', [book]);
    const attach = vi.fn();
    fixture.componentInstance.attach.subscribe(attach);
    await fixture.whenStable();
    const trigger = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    trigger.click();
    await fixture.whenStable();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    const checkbox = fixture.nativeElement.querySelector(
      'input[type="checkbox"]',
    ) as HTMLInputElement;
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    expect(attach).toHaveBeenCalledWith('b1');
  });

  it('focuses the first checkbox, then the create control for an empty catalog', async () => {
    await TestBed.configureTestingModule({ imports: [BookPicker] }).compileComponents();
    const fixture = TestBed.createComponent(BookPicker);
    fixture.componentRef.setInput('books', [book]);
    await fixture.whenStable();
    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    await fixture.whenStable();
    await wait(10);
    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('input[type="checkbox"]'),
    );

    fixture.componentInstance.close();
    fixture.componentRef.setInput('books', []);
    await fixture.whenStable();
    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    await fixture.whenStable();
    await wait(10);
    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('[data-test="book-picker-create"]'),
    );
  });

  it('shows loading, retry, pending, and item error states', async () => {
    await TestBed.configureTestingModule({ imports: [BookPicker] }).compileComponents();
    const fixture = TestBed.createComponent(BookPicker);
    fixture.componentRef.setInput('isLoading', true);
    fixture.componentRef.setInput('error', 'Offline');
    fixture.componentRef.setInput('books', [book]);
    fixture.componentRef.setInput('pendingIds', new Set(['b1']));
    fixture.componentRef.setInput('itemErrors', { b1: 'Could not attach' });
    await fixture.whenStable();
    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Offline');
    expect(fixture.nativeElement.textContent).toContain('Could not attach');
    expect(
      (fixture.nativeElement.querySelector('input[type="checkbox"]') as HTMLInputElement).disabled,
    ).toBe(true);
  });

  it('dismisses from Escape and outside pointer interaction and restores launcher focus', async () => {
    await TestBed.configureTestingModule({ imports: [BookPicker] }).compileComponents();
    const fixture = TestBed.createComponent(BookPicker);
    await fixture.whenStable();
    const trigger = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    trigger.focus();
    trigger.click();
    await fixture.whenStable();
    await wait(10);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(fixture.componentInstance.expanded()).toBe(false);
    expect(document.activeElement).toBe(trigger);

    trigger.click();
    await fixture.whenStable();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(fixture.componentInstance.expanded()).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it('uses a concrete fallback when an open picker launcher is destroyed', async () => {
    const launcher = document.createElement('button');
    document.body.append(launcher);
    const fallback = document.createElement('h1');
    fallback.tabIndex = -1;
    document.body.append(fallback);
    launcher.focus();
    try {
      await TestBed.configureTestingModule({ imports: [BookPicker] }).compileComponents();
      const fixture = TestBed.createComponent(BookPicker);
      await fixture.whenStable();
      (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
      await fixture.whenStable();
      launcher.remove();
      fixture.destroy();
      expect(document.activeElement).toBe(fallback);
    } finally {
      launcher.remove();
      fallback.remove();
    }
  });

  it('does not move focus when an inactive picker is destroyed', async () => {
    const focusTarget = document.createElement('button');
    document.body.append(focusTarget);
    focusTarget.focus();
    try {
      await TestBed.configureTestingModule({ imports: [BookPicker] }).compileComponents();
      const fixture = TestBed.createComponent(BookPicker);
      await fixture.whenStable();
      fixture.destroy();
      expect(document.activeElement).toBe(focusTarget);
    } finally {
      focusTarget.remove();
    }
  });

  it('falls back when the focused picker trigger is destroyed while open', async () => {
    const fallback = document.createElement('h1');
    fallback.tabIndex = -1;
    document.body.append(fallback);
    try {
      await TestBed.configureTestingModule({ imports: [BookPicker] }).compileComponents();
      const fixture = TestBed.createComponent(BookPicker);
      await fixture.whenStable();
      const trigger = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
      trigger.click();
      await fixture.whenStable();
      trigger.focus();
      trigger.remove();
      fixture.componentInstance.ngOnDestroy();
      fixture.destroy();
      expect(document.activeElement).toBe(fallback);
    } finally {
      fallback.remove();
    }
  });

  it('dismisses on document scroll and exposes stable mobile scrolling contracts', async () => {
    await TestBed.configureTestingModule({ imports: [BookPicker] }).compileComponents();
    const fixture = TestBed.createComponent(BookPicker);
    await fixture.whenStable();
    const trigger = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    trigger.click();
    await fixture.whenStable();
    const panel = fixture.nativeElement.querySelector('section') as HTMLElement;
    const scroller = [...panel.querySelectorAll('div')].find((element) =>
      element.classList.contains('max-h-[70vh]'),
    ) as HTMLElement;
    expect(panel.className).toContain('w-[min(22rem,calc(100vw-2rem))]');
    expect(panel.className).toContain('fixed');
    expect(scroller.className).toContain('max-h-[70vh]');
    expect(scroller.className).toContain('overflow-y-auto');
    document.dispatchEvent(new Event('scroll'));
    expect(fixture.componentInstance.expanded()).toBe(false);
  });

  it('clamps the panel horizontally and above the trigger near viewport edges', async () => {
    await TestBed.configureTestingModule({ imports: [BookPicker] }).compileComponents();
    const fixture = TestBed.createComponent(BookPicker);
    await fixture.whenStable();
    const trigger = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      top: 540,
      right: 795,
      bottom: 580,
      left: 755,
      width: 40,
      height: 40,
      x: 755,
      y: 540,
      toJSON: () => ({}),
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      if (this.tagName === 'SECTION') {
        return {
          top: 0,
          right: 300,
          bottom: 180,
          left: 0,
          width: 300,
          height: 180,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        };
      }
      return {
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        width: 0,
        height: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      };
    });
    const panel = () => fixture.nativeElement.querySelector('section') as HTMLElement;
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(800);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(600);
    trigger.click();
    await fixture.whenStable();
    await wait(10);
    fixture.componentInstance.close();
    trigger.click();
    await fixture.whenStable();
    await wait(10);
    expect(panel().style.left).toBe('492px');
    expect(panel().style.top).toBe('352px');
  });
});
