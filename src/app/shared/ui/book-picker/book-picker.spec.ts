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
});
