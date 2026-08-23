import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { AuthService } from '@app/core/auth/auth.service';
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

describe('RecipeDeletionCoordinator', () => {
  let auth: {
    isAuthenticated: ReturnType<typeof signal>;
    userId: ReturnType<typeof signal<string | null>>;
    onLogout: (listener: () => void) => () => void;
  };
  let logout!: () => void;
  let api: { deleteRecipe: ReturnType<typeof vi.fn>; undoDeleteRecipe: ReturnType<typeof vi.fn> };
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
        { provide: ToastService, useValue: toast },
      ],
    });
  }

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
    await coordinator.delete('r1');
    expect(toast.show.mock.calls[0][0]).toBe('“Soup “deluxe”” was deleted.');
    const action = toast.show.mock.calls[0][1];
    action.callback();
    await vi.waitFor(() => expect(api.undoDeleteRecipe).toHaveBeenCalledWith('r1'));
    expect(coordinator.restoredRecipe()?.id).toBe('r1');
    expect(toast.resolveSuccess).toHaveBeenCalledWith('Restored “Soup “deluxe””');
  });

  it('invalidates undo on logout and discards a late delete result', async () => {
    setup();
    let resolve!: (value: Recipe) => void;
    api.deleteRecipe.mockReturnValue(new Promise<Recipe>((r) => (resolve = r)));
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    const pending = coordinator.delete('r1');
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
    const firstDelete = coordinator.delete('r1');
    const secondDelete = coordinator.delete('r1');
    expect(secondDelete).toBe(firstDelete);
    expect(api.deleteRecipe).toHaveBeenCalledOnce();
    resolveDelete(recipe);
    await expect(firstDelete).resolves.toEqual(recipe);
  });

  it('makes a replaced callback inert by operation ID', async () => {
    setup();
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    await coordinator.delete('r1');
    const staleCallback = toast.show.mock.calls[0][1].callback;
    await coordinator.delete('r1');
    staleCallback();
    await Promise.resolve();
    expect(api.undoDeleteRecipe).not.toHaveBeenCalled();
  });

  it.for(['expiry', 'replacement', 'dismissal'] as const)(
    'makes coordinator.undo reject after toast %s',
    async (lifecycle) => {
      setup();
      const coordinator = TestBed.inject(RecipeDeletionCoordinator);
      await coordinator.delete('r1');
      const action = toast.show.mock.calls[0][1];
      action.onInvalidated();
      await expect(coordinator.undo('r1')).rejects.toThrow('Undo is no longer available');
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
    await coordinator.delete('r1');
    const pendingUndo = coordinator.undo('r1');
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
    await coordinator.delete('r1');

    const firstUndo = coordinator.undo('r1');
    await expect(coordinator.undo('r1')).rejects.toThrow('Undo is no longer available');
    expect(toast.beginPending).toHaveBeenCalledOnce();
    expect(api.undoDeleteRecipe).toHaveBeenCalledOnce();

    resolveUndo({ ...recipe, status: 'ACTIVE' });
    await expect(firstUndo).resolves.toMatchObject({ status: 'ACTIVE' });
  });

  it('dismisses a visible toast and invalidates a pending undo synchronously on logout', async () => {
    setup();
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    await coordinator.delete('r1');
    logout();
    expect(toast.invalidate).toHaveBeenCalledOnce();
    const staleCallback = toast.show.mock.calls[0][1].callback;
    staleCallback();
    expect(api.undoDeleteRecipe).not.toHaveBeenCalled();
    expect(coordinator.restoredRecipe()).toBeNull();
  });

  it('rejects a late undo result after logout as cancelled', async () => {
    setup();
    let resolveUndo!: (value: Recipe) => void;
    api.undoDeleteRecipe.mockReturnValue(new Promise<Recipe>((resolve) => (resolveUndo = resolve)));
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    await coordinator.delete('r1');
    const pendingUndo = coordinator.undo('r1');
    logout();
    resolveUndo({ ...recipe, status: 'ACTIVE' });
    await expect(pendingUndo).rejects.toBeInstanceOf(RecipeDeletionCancelledError);
    expect(coordinator.restoredRecipe()).toBeNull();
    expect(toast.resolveSuccess).not.toHaveBeenCalled();
  });

  it('rejects a late delete result when the authenticated user changes', async () => {
    setup();
    let resolveDelete!: (value: Recipe) => void;
    api.deleteRecipe.mockReturnValue(new Promise<Recipe>((resolve) => (resolveDelete = resolve)));
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    const pendingDelete = coordinator.delete('r1');
    auth.userId.set('u2');
    resolveDelete(recipe);
    await expect(pendingDelete).rejects.toBeInstanceOf(RecipeDeletionCancelledError);
    expect(toast.show).not.toHaveBeenCalled();
  });

  it('shows an error when restoration is rejected', async () => {
    setup();
    api.undoDeleteRecipe.mockRejectedValue(new Error('offline'));
    const coordinator = TestBed.inject(RecipeDeletionCoordinator);
    await coordinator.delete('r1');
    const action = toast.show.mock.calls[0][1];
    action.callback();
    await vi.waitFor(() => expect(toast.showError).toHaveBeenCalled());
    expect(coordinator.restoredRecipe()).toBeNull();
  });
});
