import { DestroyRef, Service, effect, inject, signal } from '@angular/core';
import { ApiErrorResponse } from '@app/core/api/api-error';
import { AuthService } from '@app/core/auth/auth.service';
import { BOOK_API, BookApi } from '@app/core/api/book-api';
import { RECIPE_API, RecipeApi } from '@app/core/api/recipe-api';
import { Book } from '@app/core/models/book';
import { Recipe } from '@app/core/models/recipe';
import { ToastService } from '@app/core/toast/toast.service';

export type ResourceKind = 'recipe' | 'book';
export type DeletableResource = Recipe | Book;

export interface DeletionOperation<T extends DeletableResource = DeletableResource> {
  readonly kind: ResourceKind;
  readonly id: string;
  readonly title: string;
  readonly request: () => Promise<T>;
}

export interface UndoOperation<T extends DeletableResource = DeletableResource> {
  readonly kind: ResourceKind;
  readonly id: string;
  readonly request: () => Promise<T>;
}

export type RestorationEvent =
  | {
      readonly kind: 'recipe';
      readonly id: string;
      readonly operationId: string;
      readonly resource: Recipe;
    }
  | {
      readonly kind: 'book';
      readonly id: string;
      readonly operationId: string;
      readonly resource: Book;
    };

interface UndoDescriptor {
  readonly kind: ResourceKind;
  readonly id: string;
  readonly title: string;
  readonly operationId: string;
  readonly generation: number;
  readonly userId: string;
  readonly undoUntil?: number;
}

export class RecipeDeletionCancelledError extends Error {
  readonly code = 'CANCELLED';

  constructor() {
    super('Deletion operation was cancelled.');
    this.name = 'RecipeDeletionCancelledError';
  }
}

@Service()
export class RecipeDeletionCoordinator {
  private readonly recipeApi = inject<RecipeApi>(RECIPE_API);
  private readonly bookApi = inject<BookApi>(BOOK_API);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly descriptors = new Map<string, UndoDescriptor>();
  private readonly deleteRequests = new Map<string, Promise<DeletableResource>>();
  private readonly restorationListeners = new Set<(event: RestorationEvent) => void>();
  private authGeneration = 0;
  private previousUserId: string | null = this.auth.userId();
  readonly restoredResource = signal<RestorationEvent | null>(null);

  constructor() {
    const removeLogoutListener = this.auth.onLogout?.(() => this.invalidate());
    if (removeLogoutListener) this.destroyRef.onDestroy(removeLogoutListener);
    effect(() => {
      const userId = this.auth.userId();
      const changedIdentity =
        this.previousUserId !== null && userId !== null && userId !== this.previousUserId;
      this.previousUserId = userId;
      if (!this.auth.isAuthenticated() || !userId || changedIdentity) this.invalidate();
    });
  }

  delete<T extends DeletableResource>(operation: DeletionOperation<T>): Promise<T> {
    if (!this.auth.isAuthenticated()) throw new Error('Not authenticated');
    const key = this.key(operation.kind, operation.id);
    const existing = this.deleteRequests.get(key);
    if (existing) return existing as Promise<T>;
    let request!: Promise<T>;
    request = this.performDelete(operation, () => this.deleteRequests.get(key) === request);
    this.deleteRequests.set(key, request);
    return request;
  }

  private async performDelete<T extends DeletableResource>(
    operation: DeletionOperation<T>,
    isCurrent: () => boolean,
  ): Promise<T> {
    const generation = this.authGeneration;
    const userId = this.auth.userId();
    let resource: T;
    try {
      resource = await operation.request();
    } catch (error) {
      if (!isCurrent() || !this.sessionMatches(generation, userId)) {
        this.invalidate();
        throw new RecipeDeletionCancelledError();
      }
      if (isCurrent()) this.deleteRequests.delete(this.key(operation.kind, operation.id));
      throw error;
    }
    if (!isCurrent() || !this.sessionMatches(generation, userId)) {
      this.invalidate();
      throw new RecipeDeletionCancelledError();
    }
    if (isCurrent()) this.deleteRequests.delete(this.key(operation.kind, operation.id));

    const descriptor: UndoDescriptor = Object.freeze({
      kind: operation.kind,
      id: operation.id,
      title: operation.title,
      operationId: crypto.randomUUID(),
      generation,
      userId: userId!,
      undoUntil: this.undoUntil(resource),
    });
    this.descriptors.set(this.key(operation.kind, operation.id), descriptor);
    this.toast.show(`“${descriptor.title}” was deleted.`, {
      label: 'Undo',
      callback: () =>
        void this.undoDescriptor(
          { kind: descriptor.kind, id: descriptor.id, request: () => this.undoRequest(descriptor) },
          descriptor,
        ).catch(() => undefined),
      onInvalidated: () => {
        const key = this.key(descriptor.kind, descriptor.id);
        if (this.descriptors.get(key) === descriptor) this.descriptors.delete(key);
      },
    });
    return resource;
  }

  async undo<T extends DeletableResource>(operation: UndoOperation<T>): Promise<T> {
    const descriptor = this.descriptors.get(this.key(operation.kind, operation.id));
    return this.undoDescriptor(operation, descriptor);
  }

  private async undoDescriptor<T extends DeletableResource>(
    operation: UndoOperation<T>,
    descriptor: UndoDescriptor | undefined,
  ): Promise<T> {
    const key = this.key(operation.kind, operation.id);
    if (
      !descriptor ||
      descriptor.kind !== operation.kind ||
      descriptor.id !== operation.id ||
      this.descriptors.get(key) !== descriptor ||
      descriptor.generation !== this.authGeneration ||
      descriptor.userId !== this.auth.userId() ||
      !this.auth.isAuthenticated()
    ) {
      throw new Error('Undo is no longer available');
    }
    this.descriptors.delete(key);
    this.toast.beginPending();
    try {
      const resource = await operation.request();
      if (!this.sessionMatches(descriptor.generation, descriptor.userId)) {
        this.invalidate();
        throw new RecipeDeletionCancelledError();
      }
      const event = this.createRestorationEvent(descriptor, resource);
      this.restoredResource.set(event);
      for (const listener of this.restorationListeners) listener(event);
      this.toast.resolveSuccess(`Restored “${descriptor.title}”`);
      return resource;
    } catch (error) {
      if (!this.sessionMatches(descriptor.generation, descriptor.userId)) {
        this.invalidate();
        throw new RecipeDeletionCancelledError();
      }
      this.toast.showError(
        this.isContextualStatus(error)
          ? `Undo for “${descriptor.title}” is no longer available.`
          : `Couldn't restore “${descriptor.title}”.`,
      );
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
    this.restoredResource.set(null);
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

  private key(kind: ResourceKind, id: string): string {
    return `${kind}\u0000${id}`;
  }

  private undoUntil(resource: DeletableResource): number | undefined {
    return resource.undoUntil;
  }

  private createRestorationEvent(
    descriptor: UndoDescriptor,
    resource: DeletableResource,
  ): RestorationEvent {
    if (descriptor.kind === 'recipe' && this.isRecipe(resource)) {
      return {
        kind: 'recipe',
        id: descriptor.id,
        operationId: descriptor.operationId,
        resource,
      };
    }
    if (descriptor.kind === 'book' && this.isBook(resource)) {
      return {
        kind: 'book',
        id: descriptor.id,
        operationId: descriptor.operationId,
        resource,
      };
    }
    throw new Error('Restoration response did not match its resource kind.');
  }

  private isRecipe(resource: DeletableResource): resource is Recipe {
    return 'title' in resource;
  }

  private isBook(resource: DeletableResource): resource is Book {
    return 'bookName' in resource;
  }

  private isContextualStatus(error: unknown): boolean {
    return error instanceof ApiErrorResponse && [400, 404, 409].includes(error.status);
  }

  private undoRequest(descriptor: UndoDescriptor): Promise<DeletableResource> {
    return descriptor.kind === 'recipe'
      ? this.recipeApi.undoDeleteRecipe(descriptor.id)
      : this.bookApi.undoDeleteBook(descriptor.id);
  }

  consumeRestoration(operationId: string): RestorationEvent | null {
    const event = this.restoredResource();
    if (!event || event.operationId !== operationId) return null;
    this.restoredResource.set(null);
    return event;
  }
}
