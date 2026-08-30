import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { ApiErrorResponse } from '@app/core/api/api-error';
import { BOOK_API } from '@app/core/api/book-api';
import { Book } from '@app/core/models/book';
import { BookCatalogService } from '@app/core/books/book-catalog.service';
import { RecipeDeletionCoordinator } from '@app/core/recipes/recipe-deletion-coordinator';
import { ToastService } from '@app/core/toast/toast.service';
import { BookModal } from '@shared/ui/book-modal/book-modal';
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

  it('keeps management closed until opened and exposes a focus-trapped drawer', async () => {
    const catalog = {
      books: signal<readonly Book[]>([book]),
      error: signal<string | null>(null),
      isLoading: signal(false),
      loadFirstPage: vi.fn(),
      refresh: vi.fn().mockResolvedValue(undefined),
      invalidate: vi.fn(),
      reconcile: vi.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [RecipeListBookManagement],
      providers: [
        { provide: BOOK_API, useValue: {} },
        { provide: BookCatalogService, useValue: catalog },
        {
          provide: RecipeDeletionCoordinator,
          useValue: { onRestoration: vi.fn(() => () => undefined), restoredResource: signal(null) },
        },
        provideRouter([]),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(RecipeListBookManagement);
    fixtures.add(fixture);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-test="books-heading"]')).toBeNull();

    const launcher = document.createElement('button');
    document.body.append(launcher);
    launcher.focus();
    const preexistingOverflow = document.body.style.overflow;
    fixture.componentInstance.openManage();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')?.getAttribute('aria-modal')).toBe(
      'true',
    );
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('[data-test="book-management-close"]'),
    );
    const drawer = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement;
    const focusable = drawer.querySelectorAll<HTMLElement>('button:not([disabled])');
    focusable[focusable.length - 1].focus();
    drawer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(focusable[0]);
    fixture.componentInstance.closeDrawer();
    expect(document.body.style.overflow).toBe(preexistingOverflow);
    expect(document.activeElement).toBe(launcher);
    launcher.remove();
  });

  it('opens the modal inside the drawer and gives modal Escape/outside precedence', async () => {
    const catalog = {
      books: signal<readonly Book[]>([book]),
      error: signal<string | null>(null),
      isLoading: signal(false),
      loadFirstPage: vi.fn(),
      refresh: vi.fn().mockResolvedValue(undefined),
      invalidate: vi.fn(),
      reconcile: vi.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [RecipeListBookManagement],
      providers: [
        { provide: BOOK_API, useValue: {} },
        { provide: BookCatalogService, useValue: catalog },
        {
          provide: RecipeDeletionCoordinator,
          useValue: { onRestoration: vi.fn(() => () => undefined), restoredResource: signal(null) },
        },
        provideRouter([]),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(RecipeListBookManagement);
    fixtures.add(fixture);
    const launcher = document.createElement('button');
    document.body.append(launcher);
    launcher.focus();
    fixture.componentInstance.openManage();
    fixture.detectChanges();
    await fixture.whenStable();
    const drawer = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement;
    const newBook = fixture.nativeElement.querySelector(
      '[data-test="book-management-control"]',
    ) as HTMLButtonElement;
    newBook.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[data-test="book-modal"]')).not.toBeNull();
    expect(drawer.inert).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.modalOpen()).toBe(false);
    expect(fixture.componentInstance.drawerOpen()).toBe(true);
    expect(document.activeElement).toBe(newBook);
    fixture.componentInstance.closeDrawer();
    launcher.remove();
  });

  it('does not restore drawer focus to an origin inside an inert ancestor', async () => {
    const shell = document.createElement('div');
    const launcher = document.createElement('button');
    shell.inert = true;
    shell.append(launcher);
    document.body.append(shell);
    try {
      const catalog = {
        books: signal<readonly Book[]>([]),
        error: signal<string | null>(null),
        isLoading: signal(false),
        loadFirstPage: vi.fn(),
        refresh: vi.fn().mockResolvedValue(undefined),
        invalidate: vi.fn(),
        reconcile: vi.fn(),
      };
      await TestBed.configureTestingModule({
        imports: [RecipeListBookManagement],
        providers: [
          { provide: BOOK_API, useValue: {} },
          { provide: BookCatalogService, useValue: catalog },
          {
            provide: RecipeDeletionCoordinator,
            useValue: {
              onRestoration: vi.fn(() => () => undefined),
              restoredResource: signal(null),
            },
          },
          provideRouter([]),
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(RecipeListBookManagement);
      fixtures.add(fixture);
      fixture.componentInstance.openManage();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.componentInstance['focusOrigin'] = launcher;
      fixture.componentInstance.closeDrawer();
      expect(document.activeElement).not.toBe(launcher);
    } finally {
      shell.remove();
    }
  });

  it('ignores a late save from a closed session without disturbing a reopened modal', async () => {
    let resolveCreate!: (value: Book) => void;
    const api = {
      createBook: vi.fn(() => new Promise<Book>((resolve) => (resolveCreate = resolve))),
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
    await TestBed.configureTestingModule({
      imports: [RecipeListBookManagement],
      providers: [
        { provide: BOOK_API, useValue: api },
        { provide: BookCatalogService, useValue: catalog },
        {
          provide: RecipeDeletionCoordinator,
          useValue: { onRestoration: vi.fn(() => () => undefined), restoredResource: signal(null) },
        },
        provideRouter([]),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(RecipeListBookManagement);
    fixtures.add(fixture);
    fixture.componentInstance.openCreate();
    fixture.detectChanges();
    const request = fixture.componentInstance.save({
      bookName: 'Old request',
      icon: 'Soup',
      color: '#3F5C45',
    });
    fixture.componentInstance.closeModal();
    fixture.componentInstance.openCreate();
    resolveCreate(book);
    await request;
    await fixture.whenStable();
    expect(fixture.componentInstance.modalOpen()).toBe(true);
    expect(fixture.componentInstance.pendingId()).toBeNull();
    expect(catalog.refresh).not.toHaveBeenCalled();
  });

  it('ignores a late delete after drawer close while retaining the mounted Undo listener', async () => {
    let resolveDelete!: (value: Book) => void;
    const api = {
      deleteBook: vi.fn(() => new Promise<Book>((resolve) => (resolveDelete = resolve))),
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
    const onRestoration = vi.fn(() => () => undefined);
    await TestBed.configureTestingModule({
      imports: [RecipeListBookManagement],
      providers: [
        { provide: BOOK_API, useValue: api },
        { provide: BookCatalogService, useValue: catalog },
        {
          provide: RecipeDeletionCoordinator,
          useValue: {
            delete: vi.fn(({ request }: { request: () => Promise<Book> }) => request()),
            onRestoration,
            restoredResource: signal(null),
          },
        },
        provideRouter([]),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(RecipeListBookManagement);
    fixtures.add(fixture);
    fixture.componentInstance.openManage();
    fixture.detectChanges();
    const request = fixture.componentInstance.delete(book);
    fixture.componentInstance.closeDrawer();
    resolveDelete({ ...book, status: 'PENDING_DELETE' });
    await request;
    expect(fixture.componentInstance.pendingId()).toBeNull();
    expect(catalog.invalidate).not.toHaveBeenCalled();
    expect(onRestoration).toHaveBeenCalledOnce();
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
    expect(fixture.componentInstance.modalOpen()).toBe(false);
    expect(fixture.componentInstance.drawerOpen()).toBe(false);
    fixture.componentInstance.openEdit(book);
    await fixture.componentInstance.save({ bookName: 'Dinners', icon: 'Soup', color: '#3F5C45' });
    expect(fixture.componentInstance.modalOpen()).toBe(false);
    expect(fixture.componentInstance.drawerOpen()).toBe(true);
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

  it.each([
    ['Blue', '#2F5D8C'],
    ['Orange', '#B4532A'],
  ] as const)('submits the selected %s color through the create flow', async (label, color) => {
    let resolveCreate!: (value: Book) => void;
    const createResult = new Promise<Book>((resolve) => (resolveCreate = resolve));
    const api = { createBook: vi.fn(() => createResult) };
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
    fixture.componentInstance.openCreate();
    await fixture.whenStable();
    fixture.detectChanges();

    const nameInput = fixture.nativeElement.querySelector('#book-name') as HTMLInputElement;
    nameInput.value = 'Summer meals';
    nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    const colorInput = fixture.nativeElement.querySelector(
      `input[type="radio"][value="${color}"]`,
    ) as HTMLInputElement;
    colorInput.checked = true;
    colorInput.dispatchEvent(new Event('change', { bubbles: true }));
    await fixture.whenStable();
    expect(colorInput.checked).toBe(true);
    fixture.detectChanges();
    const modal = fixture.debugElement.query(By.directive(BookModal))
      .componentInstance as BookModal;
    // The dynamic host's jsdom radio binding does not update Signal Forms state reliably.
    modal.model.update((value) => ({ ...value, bookName: 'Summer meals', color }));
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(api.createBook).toHaveBeenCalledWith({
      bookName: 'Summer meals',
      icon: 'Utensils',
      color,
    });
    expect(fixture.nativeElement.querySelector('[data-test="book-modal"]')).not.toBeNull();

    resolveCreate({ ...book, bookName: 'Summer meals', color });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[data-test="book-modal"]')).toBeNull();
    expect(catalog.refresh).toHaveBeenCalledOnce();
  });

  it.each([
    ['Blue', '#2F5D8C', 'rgb(47, 93, 140)'],
    ['Orange', '#B4532A', 'rgb(180, 83, 42)'],
  ] as const)(
    'hydrates the %s edit selection and readable preview',
    async (label, color, background) => {
      const api = { updateBook: vi.fn().mockResolvedValue({ ...book, color }) };
      await TestBed.configureTestingModule({
        imports: [RecipeListBookManagement],
        providers: [
          { provide: BOOK_API, useValue: api },
          {
            provide: BookCatalogService,
            useValue: {
              books: signal<readonly Book[]>([]),
              error: signal<string | null>(null),
              isLoading: signal(false),
              loadFirstPage: vi.fn(),
              refresh: vi.fn().mockResolvedValue(undefined),
              invalidate: vi.fn(),
              reconcile: vi.fn(),
            },
          },
          {
            provide: RecipeDeletionCoordinator,
            useValue: {
              delete: vi.fn(),
              onRestoration: vi.fn(() => () => undefined),
              restoredResource: signal(null),
            },
          },
          provideRouter([]),
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(RecipeListBookManagement);
      fixtures.add(fixture);
      fixture.componentInstance.openEdit({ ...book, color });
      await fixture.whenStable();

      const selected = fixture.nativeElement.querySelector(
        `input[type="radio"][value="${color}"]`,
      ) as HTMLInputElement;
      const preview = fixture.nativeElement.querySelector(
        '[data-test="book-preview"]',
      ) as HTMLElement;
      expect(selected.checked).toBe(true);
      expect(preview.style.backgroundColor).toBe(background);
      expect(preview.style.color).toBe('rgb(255, 255, 255)');
      fixture.nativeElement.querySelector('form').requestSubmit();
      await fixture.whenStable();
      expect(api.updateBook).toHaveBeenCalledWith('book-1', {
        bookName: book.bookName,
        icon: book.icon,
        color,
      });
    },
  );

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
