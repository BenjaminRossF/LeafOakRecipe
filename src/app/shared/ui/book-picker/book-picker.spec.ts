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
});
