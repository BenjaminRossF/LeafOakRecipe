import { TestBed } from '@angular/core/testing';
import { BookApi, BOOK_API } from '@app/core/api/book-api';
import { AuthService } from '@app/core/auth/auth.service';
import { Book } from '@app/core/models/book';
import { BookCatalogService } from './book-catalog.service';

const book: Book = {
  id: 'book-1',
  userId: 'user-1',
  bookName: 'Weeknight meals',
  normalizedBookName: 'weeknight meals',
  icon: 'Utensils',
  color: '#3F5C45',
  status: 'ACTIVE',
};

describe('BookCatalogService', () => {
  let catalog: BookCatalogService;
  let api: { getBooks: ReturnType<typeof vi.fn>; getBookById: ReturnType<typeof vi.fn> };
  let auth: {
    isAuthenticated: ReturnType<typeof vi.fn>;
    waitForReady: ReturnType<typeof vi.fn>;
    onLogout: ReturnType<typeof vi.fn>;
  };
  let logout!: () => void;

  beforeEach(() => {
    api = { getBooks: vi.fn(), getBookById: vi.fn() };
    auth = {
      isAuthenticated: vi.fn(() => true),
      waitForReady: vi.fn(async () => undefined),
      onLogout: vi.fn((listener: () => void) => {
        logout = listener;
        return () => undefined;
      }),
    };
    TestBed.configureTestingModule({
      providers: [
        BookCatalogService,
        { provide: BOOK_API, useValue: api },
        { provide: AuthService, useValue: auth },
      ],
    });
    catalog = TestBed.inject(BookCatalogService);
  });

  it('loads active books by cursor and omits pending books', async () => {
    api.getBooks.mockResolvedValue({
      books: [book, { ...book, id: 'pending', status: 'PENDING_DELETE' }],
      cursor: 'next',
    });
    await catalog.loadFirstPage();
    expect(catalog.books()).toEqual([book]);
    expect(catalog.cursor()).toBe('next');

    api.getBooks.mockResolvedValue({ books: [{ ...book, id: 'book-2' }] });
    await catalog.loadMore();
    expect(api.getBooks).toHaveBeenLastCalledWith(20, 'next', expect.any(AbortSignal));
    expect(catalog.books().map((item) => item.id)).toEqual(['book-1', 'book-2']);
  });

  it('resolves an uncached book and caches it', async () => {
    api.getBookById.mockResolvedValue(book);
    await expect(catalog.getBookById(book.id)).resolves.toEqual(book);
    expect(catalog.getCachedBookById(book.id)).toEqual(book);
  });

  it('does not call the API for an anonymous session', async () => {
    auth.isAuthenticated.mockReturnValue(false);
    await catalog.loadFirstPage();
    expect(api.getBooks).not.toHaveBeenCalled();
  });

  it('discards a page from the previous logout generation', async () => {
    let resolveOld!: (page: { books: Book[] }) => void;
    api.getBooks.mockReturnValue(new Promise((resolve) => (resolveOld = resolve)));
    const oldLoad = catalog.loadFirstPage();
    auth.isAuthenticated.mockReturnValue(false);
    logout();
    resolveOld({ books: [book] });
    await oldLoad;
    expect(catalog.books()).toEqual([]);

    auth.isAuthenticated.mockReturnValue(true);
    api.getBooks.mockResolvedValue({ books: [{ ...book, id: 'new-session-book' }] });
    await catalog.loadFirstPage();
    expect(catalog.books().map((item) => item.id)).toEqual(['new-session-book']);
  });
});
