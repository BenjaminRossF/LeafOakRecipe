import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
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
    userId: ReturnType<typeof signal<string | null>>;
    onLogout: ReturnType<typeof vi.fn>;
    sessionGeneration: ReturnType<typeof signal<number>>;
  };
  let logout!: () => void;

  beforeEach(() => {
    api = { getBooks: vi.fn(), getBookById: vi.fn() };
    auth = {
      isAuthenticated: vi.fn(() => true),
      waitForReady: vi.fn(async () => undefined),
      userId: signal('user-1'),
      onLogout: vi.fn((listener: () => void) => {
        logout = listener;
        return () => undefined;
      }),
      sessionGeneration: signal(1),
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

  it('resolves active and pending books without adding pending books to the catalog', async () => {
    api.getBookById.mockResolvedValueOnce(book);
    await expect(catalog.resolveSelectedBook('book-1')).resolves.toEqual({
      state: 'active',
      book,
    });

    const pending = {
      ...book,
      id: 'pending',
      status: 'PENDING_DELETE' as const,
      undoUntil: Math.floor(Date.now() / 1000) + 60,
    };
    api.getBookById.mockResolvedValueOnce(pending);
    await expect(catalog.resolveSelectedBook('pending')).resolves.toEqual({
      state: 'pending',
      book: pending,
    });
    expect(catalog.books()).not.toContainEqual(pending);
  });

  it('returns unavailable for expired, missing, and foreign books', async () => {
    api.getBookById.mockResolvedValueOnce({
      ...book,
      status: 'PENDING_DELETE',
      undoUntil: Math.floor(Date.now() / 1000) - 1,
    });
    await expect(catalog.resolveSelectedBook('expired')).resolves.toEqual({
      state: 'unavailable',
      book: null,
    });

    api.getBookById.mockRejectedValueOnce(new Error('missing'));
    await expect(catalog.resolveSelectedBook('missing')).resolves.toEqual({
      state: 'unavailable',
      book: null,
    });

    api.getBookById.mockResolvedValueOnce({ ...book, userId: 'other-user' });
    await expect(catalog.resolveSelectedBook('foreign')).resolves.toEqual({
      state: 'unavailable',
      book: null,
    });
  });

  it('does not look up a selected book anonymously', async () => {
    auth.isAuthenticated.mockReturnValue(false);
    await expect(catalog.resolveSelectedBook('book-1')).resolves.toEqual({
      state: 'unavailable',
      book: null,
    });
    expect(api.getBookById).not.toHaveBeenCalled();
  });

  it('treats an authenticated session without a user identity as unavailable', async () => {
    auth.userId.set(null);
    await expect(catalog.resolveSelectedBook('book-1')).resolves.toEqual({
      state: 'unavailable',
      book: null,
    });
    expect(api.getBookById).not.toHaveBeenCalled();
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

  it('invalidates cache and aborts in-flight lookups when identity changes without logout', async () => {
    api.getBookById.mockReturnValue(new Promise(() => undefined));
    const lookup = catalog.getBookById('book-1');
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    const controller = api.getBookById.mock.calls[0][1] as AbortSignal;
    expect(controller.aborted).toBe(false);
    auth.sessionGeneration.set(2);
    TestBed.flushEffects();
    expect(controller.aborted).toBe(true);
    expect(catalog.books()).toEqual([]);
    void lookup;
  });
});
