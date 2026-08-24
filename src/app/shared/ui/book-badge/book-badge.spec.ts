import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BookBadge } from './book-badge';
import { Book } from '@app/core/models/book';

const book: Book = {
  id: 'b1',
  userId: 'u1',
  bookName: 'A very long book name',
  normalizedBookName: 'a very long book name',
  icon: 'Wine',
  color: '#3F5C45',
  status: 'ACTIVE',
};

describe('BookBadge', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BookBadge],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('is a linked, labelled badge with a decorative literal icon', async () => {
    const fixture = TestBed.createComponent(BookBadge);
    fixture.componentRef.setInput('book', book);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-test="book-badge"]')?.getAttribute('href')).toBe(
      '/recipes?bookId=b1',
    );
    expect(el.querySelector('svg[lucidewine][aria-hidden="true"]')).not.toBeNull();
    expect(el.querySelector('[data-test="book-badge"]')?.getAttribute('aria-label')).toContain(
      book.bookName,
    );
  });
  it.each([
    ['#777777', '#000000'],
    ['#EEEEEE', '#000000'],
    ['#111111', '#FFFFFF'],
    ['#3F5C45', '#FFFFFF'],
  ])('chooses the higher-contrast canonical foreground for %s', async (color, foreground) => {
    const fixture = TestBed.createComponent(BookBadge);
    fixture.componentRef.setInput('book', { ...book, color });
    await fixture.whenStable();
    const badge = fixture.nativeElement.querySelector('[data-test="book-badge"]') as HTMLElement;
    expect(badge.style.getPropertyValue('--book-foreground')).toBe(foreground);
    expect(badge.className).toContain('focus-visible:ring-2');
  });
});
