import { TestBed } from '@angular/core/testing';
import { BookFilterChip } from './book-filter-chip';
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

describe('BookFilterChip', () => {
  it('emits a separate aria-pressed toggle state', async () => {
    await TestBed.configureTestingModule({ imports: [BookFilterChip] }).compileComponents();
    const fixture = TestBed.createComponent(BookFilterChip);
    fixture.componentRef.setInput('book', book);
    fixture.componentRef.setInput('selected', true);
    const toggled = vi.fn();
    fixture.componentInstance.toggled.subscribe(toggled);
    await fixture.whenStable();
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(button.getAttribute('aria-pressed')).toBe('true');
    button.click();
    expect(toggled).toHaveBeenCalledWith(false);
  });
});
