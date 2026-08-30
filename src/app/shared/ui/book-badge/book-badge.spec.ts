import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { test } from 'vitest';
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

  it('renders the badge content with the computed foreground', async () => {
    const fixture = TestBed.createComponent(BookBadge);
    fixture.componentRef.setInput('book', book);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const badge = el.querySelector('[data-test="book-badge"]') as HTMLAnchorElement;
    const marker = badge.querySelector('[data-test="book-badge-marker"]') as HTMLElement;
    const icon = badge.querySelector('svg[lucidewine]');

    expect(badge.textContent).toContain(book.bookName);
    expect(badge.style.getPropertyValue('--book-color')).toBe(book.color);
    expect(badge.className).toContain('min-h-11');
    expect(marker.className).toContain('bg-[color:var(--book-color)]');
    expect(marker.getAttribute('aria-hidden')).toBe('true');
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(badge.href).toContain('/recipes?bookId=b1');
    expect(badge.getAttribute('aria-label')).toBe(`Filter recipes by ${book.bookName}`);
  });

  test.for([
    ['#FAF8F5', '#000000'],
    ['#2C2416', '#FFFFFF'],
    ['#2F5D8C', '#FFFFFF'],
    ['#B4532A', '#FFFFFF'],
    ['#abcdef', '#000000'],
    ['not-a-color', '#000000'],
  ])('renders the expected foreground for %s', async ([color, foreground]) => {
    const fixture = TestBed.createComponent(BookBadge);
    fixture.componentRef.setInput('book', { ...book, color });
    await fixture.whenStable();
    const badge = fixture.nativeElement.querySelector('[data-test="book-badge"]') as HTMLElement;
    const marker = badge.querySelector('[data-test="book-badge-marker"]') as HTMLElement;
    expect(badge.style.getPropertyValue('--book-color')).toBe(color);
    expect(badge.className).toContain('min-h-11');
    expect(badge.style.getPropertyValue('--book-foreground')).toBe(foreground);
    expect(marker).not.toBeNull();
    expect(badge.className).toContain('focus-visible:ring-2');
  });
});
