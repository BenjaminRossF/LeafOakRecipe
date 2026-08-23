import { Service, DestroyRef, effect, inject, signal } from '@angular/core';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { AuthService } from '@app/core/auth/auth.service';
import { Recipe } from '@app/core/models/recipe';
import { ToastService } from '@app/core/toast/toast.service';

export interface RestorationEvent {
  readonly id: string;
  readonly operationId: string;
  readonly recipe: Recipe;
}

interface UndoDescriptor {
  readonly id: string;
  readonly title: string;
  readonly operationId: string;
  readonly generation: number;
  readonly userId: string;
}

export class RecipeDeletionCancelledError extends Error {
  readonly code = 'CANCELLED';

  constructor() {
    super('Recipe deletion operation was cancelled.');
    this.name = 'RecipeDeletionCancelledError';
  }
}

@Service()
export class RecipeDeletionCoordinator {
  private readonly api = inject(RECIPE_API);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly descriptors = new Map<string, UndoDescriptor>();
  private readonly deleteRequests = new Map<string, Promise<Recipe>>();
  private readonly restorationListeners = new Set<(event: RestorationEvent) => void>();
  private authGeneration = 0;
  private previousUserId: string | null = this.auth.userId();
  readonly restoredRecipe = signal<RestorationEvent | null>(null);

  constructor() {
    const removeLogoutListener = this.auth.onLogout?.(() => this.invalidate());
    if (removeLogoutListener) this.destroyRef.onDestroy(removeLogoutListener);
    effect(() => {
      const userId = this.auth.userId();
      const changedIdentity =
        this.previousUserId !== null && userId !== null && userId !== this.previousUserId;
      this.previousUserId = userId;
      // A subject change is a new session even when the OIDC state remains true.
      if (!this.auth.isAuthenticated() || !userId || changedIdentity) {
        this.invalidate();
      }
    });
  }

  delete(id: string): Promise<Recipe> {
    if (!this.auth.isAuthenticated()) throw new Error('Not authenticated');
    const existing = this.deleteRequests.get(id);
    if (existing) return existing;
    let request!: Promise<Recipe>;
    request = this.performDelete(id, () => this.deleteRequests.get(id) === request);
    this.deleteRequests.set(id, request);
    return request;
  }

  private async performDelete(id: string, isCurrent: () => boolean): Promise<Recipe> {
    const generation = this.authGeneration;
    const userId = this.auth.userId();
    let recipe: Recipe;
    try {
      recipe = await this.api.deleteRecipe(id);
    } catch (error) {
      if (!isCurrent() || !this.sessionMatches(generation, userId)) {
        this.invalidate();
        throw new RecipeDeletionCancelledError();
      }
      if (isCurrent()) this.deleteRequests.delete(id);
      throw error;
    }
    if (!isCurrent() || !this.sessionMatches(generation, userId)) {
      this.invalidate();
      throw new RecipeDeletionCancelledError();
    }
    if (isCurrent()) this.deleteRequests.delete(id);

    const descriptor: UndoDescriptor = Object.freeze({
      id,
      title: recipe.title,
      operationId: crypto.randomUUID(),
      generation,
      userId: userId!,
    });
    this.descriptors.set(id, descriptor);
    this.toast.show(`“${descriptor.title}” was deleted.`, {
      label: 'Undo',
      callback: () => void this.undoDescriptor(descriptor).catch(() => undefined),
      onInvalidated: () => {
        if (this.descriptors.get(descriptor.id) === descriptor)
          this.descriptors.delete(descriptor.id);
      },
    });
    return recipe;
  }

  async undo(id: string): Promise<Recipe> {
    const descriptor = this.descriptors.get(id);
    return this.undoDescriptor(descriptor);
  }

  private async undoDescriptor(descriptor: UndoDescriptor | undefined): Promise<Recipe> {
    if (
      !descriptor ||
      this.descriptors.get(descriptor.id) !== descriptor ||
      descriptor.generation !== this.authGeneration ||
      descriptor.userId !== this.auth.userId() ||
      !this.auth.isAuthenticated()
    ) {
      throw new Error('Undo is no longer available');
    }
    this.descriptors.delete(descriptor.id);
    this.toast.beginPending();
    try {
      const recipe = await this.api.undoDeleteRecipe(descriptor.id);
      if (!this.sessionMatches(descriptor.generation, descriptor.userId)) {
        this.invalidate();
        throw new RecipeDeletionCancelledError();
      }
      const event = { id: descriptor.id, operationId: descriptor.operationId, recipe };
      this.restoredRecipe.set(event);
      for (const listener of this.restorationListeners) listener(event);
      this.toast.resolveSuccess(`Restored “${descriptor.title}”`);
      return recipe;
    } catch (error) {
      if (!this.sessionMatches(descriptor.generation, descriptor.userId)) {
        this.invalidate();
        throw new RecipeDeletionCancelledError();
      }
      this.toast.showError(`Couldn't restore “${descriptor.title}”.`);
      throw error;
    }
  }

  onRestoration(listener: (event: RestorationEvent) => void): () => void {
    this.restorationListeners.add(listener);
    return () => this.restorationListeners.delete(listener);
  }

  private invalidate(): void {
    this.authGeneration++;
    this.deleteRequests.clear();
    this.descriptors.clear();
    this.restoredRecipe.set(null);
    this.toast.invalidate();
  }

  private sessionMatches(generation: number, userId: string | null): boolean {
    return (
      this.auth.isAuthenticated() &&
      !!userId &&
      this.auth.userId() === userId &&
      generation === this.authGeneration
    );
  }

  consumeRestoration(operationId: string): RestorationEvent | null {
    const event = this.restoredRecipe();
    if (!event || event.operationId !== operationId) return null;
    this.restoredRecipe.set(null);
    return event;
  }
}
