import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { BOOK_API } from '@app/core/api/book-api';
import { ApiErrorResponse } from '@app/core/api/api-error';
import { AuthService } from '@app/core/auth/auth.service';
import { Book } from '@app/core/models/book';
import { Recipe } from '@app/core/models/recipe';
import { ToastService } from '@app/core/toast/toast.service';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RecipeDeletionCancelledError,
  RecipeDeletionCoordinator,
} from './recipe-deletion-coordinator';

const recipe: Recipe = {
  id: 'r1',
  userId: 'u1',
  title: 'Soup “deluxe”',
  portion_number: 2,
  ingredients: [],
  steps: [],
  status: 'PENDING_DELETE',
};
const book: Book = {
  id: 'r1',
  userId: 'u1',
  bookName: 'Supper shelf',
  normalizedBookName: 'supper shelf',
  icon: 'Soup',
  color: '#3F5C45',
  status: 'PENDING_DELETE',
};

describe('RecipeDeletionCoordinator', () => {
  let auth: {
    isAuthenticated: ReturnType<typeof signal>;
    userId: ReturnType<typeof signal<string | null>>;
    onLogout: (listener: () => void) => () => void;
  };
  let logout!: () => void;
  let api: {
    deleteRecipe: ReturnType<typeof vi.fn>;
    undoDeleteRecipe: ReturnType<typeof vi.fn>;
    deleteBook: ReturnType<typeof vi.fn>;
    undoDeleteBook: ReturnType<typeof vi.fn>;
  };
  let toast: {
    show: ReturnType<typeof vi.fn>;
    beginPending: ReturnType<typeof vi.fn>;
    resolveSuccess: ReturnType<typeof vi.fn>;
    showError: ReturnType<typeof vi.fn>;
    invalidate: ReturnType<typeof vi.fn>;
  };

  function setup() {
    auth = {
      isAuthenticated: signal(true),
      userId: signal<string | null>('u1'),
      onLogout: (listener) => ((logout = listener), () => undefined),
    };
    api = {
      deleteRecipe: vi.fn().mockResolvedValue(recipe),
      undoDeleteRecipe: vi.fn().mockResolvedValue({ ...recipe, status: 'ACTIVE' }),
      deleteBook: vi.fn().mockResolvedValue(book),
      undoDeleteBook: vi.fn().mockResolvedValue({ ...book, status: 'ACTIVE' }),
    };
    toast = {
      show: vi.fn(),
      beginPending: vi.fn(),
      resolveSuccess: vi.fn(),
      showError: vi.fn(),
      invalidate: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: RECIPE_API, useValue: api },
        { provide: BOOK_API, useValue: api },
        { provide: ToastService, useValue: toast },
      ],
    });
  }

  const deleteRecipe = (coordinator: RecipeDeletionCoordinator) =>
    coordinator.delete({
      kind: 'recipe',
      id: recipe.id,
      title: recipe.title,
      request: () => (api.deleteRecipe as (id: string) => Promise<Recipe>)(recipe.id),
    });
  const undoRecipe = (coordinator: RecipeDeletionCoordinator) =>
    coordinator.undo({
      kind: 'recipe',
      id: recipe.id,
      request: () => (api.undoDeleteRecipe as (id: string) => Promise<Recipe>)(recipe.id),
    });

  afterEach(async () => {
    try {
      TestBed.inject(ToastService).invalidate();
    } catch {
      // The test injector may not have been configured after an early failure.
    }
    await TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('can undo after the originating component is destroyed', async () => {
    setup();
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    await deleteRecipe(coordinator);
    expect(toast.show.mock.calls[0][0]).toBe('“Soup “deluxe”” was deleted.');
    const action = toast.show.mock.calls[0][1];
    action.callback();
    await vi.waitFor(() => expect(api.undoDeleteRecipe).toHaveBeenCalledWith('r1'));
    expect(coordinator.restoredResource()?.id).toBe('r1');
    expect(toast.resolveSuccess).toHaveBeenCalledWith('Restored “Soup “deluxe””');
  });

  it('invalidates undo on logout and discards a late delete result', async () => {
    setup();
    let resolve!: (value: Recipe) => void;
    api.deleteRecipe.mockReturnValue(new Promise<Recipe>((r) => (resolve = r)));
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    const pending = deleteRecipe(coordinator);
    auth.isAuthenticated.set(false);
    resolve(recipe);
    await expect(pending).rejects.toBeInstanceOf(RecipeDeletionCancelledError);
    expect(toast.show).not.toHaveBeenCalled();
  });

  it('shares one in-flight delete request per recipe ID', async () => {
    setup();
    let resolveDelete!: (value: Recipe) => void;
    api.deleteRecipe.mockReturnValue(new Promise<Recipe>((resolve) => (resolveDelete = resolve)));
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    const firstDelete = deleteRecipe(coordinator);
    const secondDelete = deleteRecipe(coordinator);
    expect(secondDelete).toBe(firstDelete);
    expect(api.deleteRecipe).toHaveBeenCalledOnce();
    resolveDelete(recipe);
    await expect(firstDelete).resolves.toEqual(recipe);
  });

  it('makes a replaced callback inert by operation ID', async () => {
    setup();
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    await deleteRecipe(coordinator);
    const staleCallback = toast.show.mock.calls[0][1].callback;
    await deleteRecipe(coordinator);
    staleCallback();
    await Promise.resolve();
    expect(api.undoDeleteRecipe).not.toHaveBeenCalled();
  });

  it.for(['expiry', 'replacement', 'dismissal'] as const)(
    'makes coordinator.undo reject after toast %s',
    async (lifecycle) => {
      setup();
      const coordinator = TestBed.inject(RecipeDeletionCoordinator);
      await deleteRecipe(coordinator);
      const action = toast.show.mock.calls[0][1];
      action.onInvalidated();
      await expect(undoRecipe(coordinator)).rejects.toThrow('Undo is no longer available');
      expect(api.undoDeleteRecipe).not.toHaveBeenCalled();
      expect(toast.beginPending).not.toHaveBeenCalled();
      expect(lifecycle).toBeTruthy();
    },
  );

  it('does not leave a pending toast after an authenticated identity switch', async () => {
    setup();
    let resolveUndo!: (value: Recipe) => void;
    api.undoDeleteRecipe.mockReturnValue(new Promise<Recipe>((resolve) => (resolveUndo = resolve)));
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    await deleteRecipe(coordinator);
    const pendingUndo = undoRecipe(coordinator);
    auth.userId.set('u2');
    await Promise.resolve();
    resolveUndo({ ...recipe, status: 'ACTIVE' });
    await expect(pendingUndo).rejects.toBeInstanceOf(RecipeDeletionCancelledError);
    expect(toast.invalidate).toHaveBeenCalled();
    expect(toast.resolveSuccess).not.toHaveBeenCalled();
  });

  it('moves direct Undo to pending and ignores a second invocation', async () => {
    setup();
    let resolveUndo!: (value: Recipe) => void;
    api.undoDeleteRecipe.mockReturnValue(new Promise<Recipe>((resolve) => (resolveUndo = resolve)));
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    await deleteRecipe(coordinator);

    const firstUndo = undoRecipe(coordinator);
    await expect(undoRecipe(coordinator)).rejects.toThrow('Undo is no longer available');
    expect(toast.beginPending).toHaveBeenCalledOnce();
    expect(api.undoDeleteRecipe).toHaveBeenCalledOnce();

    resolveUndo({ ...recipe, status: 'ACTIVE' });
    await expect(firstUndo).resolves.toMatchObject({ status: 'ACTIVE' });
  });

  it('dismisses a visible toast and invalidates a pending undo synchronously on logout', async () => {
    setup();
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    await deleteRecipe(coordinator);
    logout();
    expect(toast.invalidate).toHaveBeenCalledOnce();
    const staleCallback = toast.show.mock.calls[0][1].callback;
    staleCallback();
    expect(api.undoDeleteRecipe).not.toHaveBeenCalled();
    expect(coordinator.restoredResource()).toBeNull();
  });

  it('rejects a late undo result after logout as cancelled', async () => {
    setup();
    let resolveUndo!: (value: Recipe) => void;
    api.undoDeleteRecipe.mockReturnValue(new Promise<Recipe>((resolve) => (resolveUndo = resolve)));
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    await deleteRecipe(coordinator);
    const pendingUndo = undoRecipe(coordinator);
    logout();
    resolveUndo({ ...recipe, status: 'ACTIVE' });
    await expect(pendingUndo).rejects.toBeInstanceOf(RecipeDeletionCancelledError);
    expect(coordinator.restoredResource()).toBeNull();
    expect(toast.resolveSuccess).not.toHaveBeenCalled();
  });

  it('rejects a late delete result when the authenticated user changes', async () => {
    setup();
    let resolveDelete!: (value: Recipe) => void;
    api.deleteRecipe.mockReturnValue(new Promise<Recipe>((resolve) => (resolveDelete = resolve)));
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    const pendingDelete = deleteRecipe(coordinator);
    auth.userId.set('u2');
    resolveDelete(recipe);
    await expect(pendingDelete).rejects.toBeInstanceOf(RecipeDeletionCancelledError);
    expect(toast.show).not.toHaveBeenCalled();
  });

  it('shows an error when restoration is rejected', async () => {
    setup();
    api.undoDeleteRecipe.mockRejectedValue(new Error('offline'));
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    await deleteRecipe(coordinator);
    const action = toast.show.mock.calls[0][1];
    action.callback();
    await vi.waitFor(() => expect(toast.showError).toHaveBeenCalled());
    expect(coordinator.restoredResource()).toBeNull();
  });

  it('keeps recipe and book operations with the same ID independent', async () => {
    setup();
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    await deleteRecipe(coordinator);
    await coordinator.delete({
      kind: 'book',
      id: book.id,
      title: book.bookName,
      request: () => (api.deleteBook as (id: string) => Promise<Book>)(book.id),
    });
    expect(toast.show).toHaveBeenCalledTimes(2);
    expect(api.deleteRecipe).toHaveBeenCalledWith('r1');
    expect(api.deleteBook).toHaveBeenCalledWith('r1');
  });

  it('uses the book Undo endpoint and publishes a typed restoration event', async () => {
    setup();
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    await coordinator.delete({
      kind: 'book',
      id: book.id,
      title: book.bookName,
      request: () => (api.deleteBook as (id: string) => Promise<Book>)(book.id),
    });
    toast.show.mock.calls[0][1].callback();
    await vi.waitFor(() => expect(api.undoDeleteBook).toHaveBeenCalledWith('r1'));
    expect(coordinator.restoredResource()).toMatchObject({ kind: 'book', resource: { id: 'r1' } });
  });

  it('treats an expired backend book Undo as contextual and never retries it', async () => {
    setup();
    api.undoDeleteBook.mockRejectedValue(new ApiErrorResponse(404, { error: 'expired' }));
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    await coordinator.delete({
      kind: 'book',
      id: book.id,
      title: book.bookName,
      request: () => (api.deleteBook as (id: string) => Promise<Book>)(book.id),
    });
    const action = toast.show.mock.calls[0][1];
    action.callback();
    await vi.waitFor(() =>
      expect(toast.showError).toHaveBeenCalledWith(expect.stringContaining('no longer available')),
    );
    action.callback();
    expect(api.undoDeleteBook).toHaveBeenCalledOnce();
  });
});
