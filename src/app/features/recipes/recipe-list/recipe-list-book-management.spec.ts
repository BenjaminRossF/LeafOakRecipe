import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ApiErrorResponse } from '@app/core/api/api-error';
import { BOOK_API } from '@app/core/api/book-api';
import { Book } from '@app/core/models/book';
import { BookCatalogService } from '@app/core/books/book-catalog.service';
import { RecipeDeletionCoordinator } from '@app/core/recipes/recipe-deletion-coordinator';
import { ToastService } from '@app/core/toast/toast.service';
import { afterEach } from 'vitest';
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
  const fixtures = new Set<ComponentFixture<RecipeListBookManagement>>();

  afterEach(async () => {
    for (const fixture of fixtures) fixture.destroy();
    fixtures.clear();
    try {
      TestBed.inject(ToastService).invalidate();
    } catch {
      // This suite supplies a coordinator fake and may not instantiate ToastService.
    }
    await TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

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
      reconcile: vi.fn(),
    };
    const deletionCoordinator = {
      delete: vi.fn(({ request }: { request: () => Promise<Book> }) => request()),
      onRestoration: vi.fn(() => () => undefined),
      restoredResource: signal(null),
    };
    await TestBed.configureTestingModule({
      imports: [RecipeListBookManagement],
      providers: [
        { provide: BOOK_API, useValue: api },
        { provide: BookCatalogService, useValue: catalog },
        { provide: RecipeDeletionCoordinator, useValue: deletionCoordinator },
        provideRouter([]),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(RecipeListBookManagement);
    fixtures.add(fixture);
    const created = vi.fn();
    const updated = vi.fn();
    const deleted = vi.fn();
    const filterCleared = vi.fn();
    const reloadRequested = vi.fn();
    fixture.componentInstance.created.subscribe(created);
    fixture.componentInstance.updated.subscribe(updated);
    fixture.componentInstance.deleted.subscribe(deleted);
    fixture.componentInstance.bookFilterCleared.subscribe(filterCleared);
    fixture.componentInstance.recipesReloadRequested.subscribe(reloadRequested);
    fixture.componentInstance.openCreate();
    await fixture.componentInstance.save({ bookName: 'Meals', icon: 'Soup', color: '#3F5C45' });
    fixture.componentInstance.openEdit(book);
    await fixture.componentInstance.save({ bookName: 'Dinners', icon: 'Soup', color: '#3F5C45' });
    fixture.componentRef.setInput('selectedBookId', 'book-1');
    await fixture.whenStable();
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
    expect(filterCleared).toHaveBeenCalledOnce();
    expect(reloadRequested).not.toHaveBeenCalled();
  });

  it('reconciles an active book restored through the Undo coordinator', async () => {
    let restorationListener!: (event: {
      kind: 'book';
      id: string;
      operationId: string;
      resource: Book;
    }) => void;
    const catalog = {
      books: signal<readonly Book[]>([]),
      error: signal<string | null>(null),
      isLoading: signal(false),
      loadFirstPage: vi.fn(),
      refresh: vi.fn().mockResolvedValue(undefined),
      invalidate: vi.fn(),
      reconcile: vi.fn(),
    };
    const deletionCoordinator = {
      delete: vi.fn(),
      onRestoration: vi.fn((listener: typeof restorationListener) => {
        restorationListener = listener;
        return () => undefined;
      }),
      restoredResource: signal(null),
      consumeRestoration: vi.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [RecipeListBookManagement],
      providers: [
        { provide: BOOK_API, useValue: {} },
        { provide: BookCatalogService, useValue: catalog },
        { provide: RecipeDeletionCoordinator, useValue: deletionCoordinator },
        provideRouter([]),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(RecipeListBookManagement);
    fixtures.add(fixture);
    await fixture.whenStable();
    const restored = { ...book, status: 'ACTIVE' as const };
    restorationListener({
      kind: 'book',
      id: book.id,
      operationId: 'restore-1',
      resource: restored,
    });
    expect(catalog.reconcile).toHaveBeenCalledWith(restored);
    expect(deletionCoordinator.consumeRestoration).toHaveBeenCalledWith('restore-1');
  });

  it('trims submitted names and maps duplicate conflicts inline', async () => {
    const api = {
      createBook: vi.fn().mockRejectedValue(new ApiErrorResponse(409, { error: 'duplicate' })),
      updateBook: vi.fn(),
    };
    const catalog = {
      books: signal<readonly Book[]>([]),
      error: signal<string | null>(null),
      isLoading: signal(false),
      loadFirstPage: vi.fn(),
      refresh: vi.fn().mockResolvedValue(undefined),
      invalidate: vi.fn(),
      reconcile: vi.fn(),
    };
    const deletionCoordinator = {
      delete: vi.fn(),
      onRestoration: vi.fn(() => () => undefined),
      restoredResource: signal(null),
    };
    await TestBed.configureTestingModule({
      imports: [RecipeListBookManagement],
      providers: [
        { provide: BOOK_API, useValue: api },
        { provide: BookCatalogService, useValue: catalog },
        { provide: RecipeDeletionCoordinator, useValue: deletionCoordinator },
        provideRouter([]),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(RecipeListBookManagement);
    fixtures.add(fixture);
    await fixture.componentInstance.save({ bookName: '  Meals  ', icon: 'Soup', color: '#3F5C45' });
    expect(api.createBook).toHaveBeenCalledWith({
      bookName: 'Meals',
      icon: 'Soup',
      color: '#3F5C45',
    });
    expect(fixture.componentInstance.error()).toBe('A book with this name already exists.');
  });

  it('resets pending state after client validation so a valid save can proceed', async () => {
    const api = {
      createBook: vi.fn().mockResolvedValue(book),
      updateBook: vi.fn(),
    };
    const catalog = {
      books: signal<readonly Book[]>([]),
      error: signal<string | null>(null),
      isLoading: signal(false),
      loadFirstPage: vi.fn(),
      refresh: vi.fn().mockResolvedValue(undefined),
      invalidate: vi.fn(),
      reconcile: vi.fn(),
    };
    const deletionCoordinator = {
      delete: vi.fn(),
      onRestoration: vi.fn(() => () => undefined),
      restoredResource: signal(null),
    };
    await TestBed.configureTestingModule({
      imports: [RecipeListBookManagement],
      providers: [
        { provide: BOOK_API, useValue: api },
        { provide: BookCatalogService, useValue: catalog },
        { provide: RecipeDeletionCoordinator, useValue: deletionCoordinator },
        provideRouter([]),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(RecipeListBookManagement);
    fixtures.add(fixture);

    await fixture.componentInstance.save({ bookName: '   ', icon: 'Soup', color: '#3F5C45' });
    expect(fixture.componentInstance.pendingId()).toBeNull();
    await fixture.componentInstance.save({ bookName: 'Meals', icon: 'Soup', color: '#3F5C45' });

    expect(api.createBook).toHaveBeenCalledOnce();
  });

  it.for([400, 404, 409] as const)('keeps book delete status %s contextual', async (status) => {
    const api = {
      deleteBook: vi.fn().mockRejectedValue(new ApiErrorResponse(status, { error: 'failure' })),
    };
    const catalog = {
      books: signal<readonly Book[]>([book]),
      error: signal<string | null>(null),
      isLoading: signal(false),
      loadFirstPage: vi.fn(),
      refresh: vi.fn().mockResolvedValue(undefined),
      invalidate: vi.fn(),
      reconcile: vi.fn(),
    };
    const deletionCoordinator = {
      delete: vi.fn(({ request }: { request: () => Promise<Book> }) => request()),
      onRestoration: vi.fn(() => () => undefined),
      restoredResource: signal(null),
    };
    await TestBed.configureTestingModule({
      imports: [RecipeListBookManagement],
      providers: [
        { provide: BOOK_API, useValue: api },
        { provide: BookCatalogService, useValue: catalog },
        { provide: RecipeDeletionCoordinator, useValue: deletionCoordinator },
        provideRouter([]),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(RecipeListBookManagement);
    fixtures.add(fixture);
    await fixture.componentInstance.delete(book);
    const message = fixture.componentInstance.error()!;
    expect(message).toContain('Meals');
    expect(message).toContain(
      status === 400 ? 'request was invalid' : status === 404 ? 'no longer exists' : 'right now',
    );
  });
});
