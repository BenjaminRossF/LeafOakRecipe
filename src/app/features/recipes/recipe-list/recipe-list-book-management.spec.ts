import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BOOK_API } from '@app/core/api/book-api';
import { Book } from '@app/core/models/book';
import { BookCatalogService } from '@app/core/books/book-catalog.service';
import { RecipeListBookManagement } from './recipe-list-book-management';

const book: Book = {
  id: 'book-1',
  userId: 'user-1',
  bookName: 'Meals',
  normalizedBookName: 'meals',
  icon: 'Soup',
  color: '#3F5C45',
  status: 'ACTIVE',
};

describe('RecipeListBookManagement', () => {
  it('owns typed create, update, and delete API orchestration', async () => {
    const api = {
      createBook: vi.fn().mockResolvedValue(book),
      updateBook: vi.fn().mockResolvedValue({ ...book, bookName: 'Dinners' }),
      deleteBook: vi.fn().mockResolvedValue({ ...book, status: 'PENDING_DELETE' }),
    };
    const catalog = {
      books: signal<readonly Book[]>([book]),
      error: signal<string | null>(null),
      isLoading: signal(false),
      loadFirstPage: vi.fn(),
      refresh: vi.fn().mockResolvedValue(undefined),
      invalidate: vi.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [RecipeListBookManagement],
      providers: [
        { provide: BOOK_API, useValue: api },
        { provide: BookCatalogService, useValue: catalog },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(RecipeListBookManagement);
    const created = vi.fn();
    const updated = vi.fn();
    const deleted = vi.fn();
    fixture.componentInstance.created.subscribe(created);
    fixture.componentInstance.updated.subscribe(updated);
    fixture.componentInstance.deleted.subscribe(deleted);
    fixture.componentInstance.openCreate();
    await fixture.componentInstance.save({ bookName: 'Meals', icon: 'Soup', color: '#3F5C45' });
    fixture.componentInstance.openEdit(book);
    await fixture.componentInstance.save({ bookName: 'Dinners', icon: 'Soup', color: '#3F5C45' });
    await fixture.componentInstance.delete(book);
    expect(api.createBook).toHaveBeenCalledOnce();
    expect(api.updateBook).toHaveBeenCalledWith(
      'book-1',
      expect.objectContaining({ bookName: 'Dinners' }),
    );
    expect(api.deleteBook).toHaveBeenCalledWith('book-1');
    expect(created).toHaveBeenCalledWith(book);
    expect(updated).toHaveBeenCalledWith(expect.objectContaining({ bookName: 'Dinners' }));
    expect(deleted).toHaveBeenCalledWith(expect.objectContaining({ status: 'PENDING_DELETE' }));
    expect(catalog.invalidate).toHaveBeenCalledWith('book-1');
  });
});
