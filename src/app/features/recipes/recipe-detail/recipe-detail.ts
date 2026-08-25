import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  resource,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  LucideArrowDown,
  LucideArrowUp,
  LucideEllipsis,
  LucidePencil,
  LucideLoaderCircle,
  LucideTrash2,
  LucideX,
} from '@lucide/angular';
import { RouterLink, Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import {
  applyEach,
  FormField,
  form,
  maxLength,
  min,
  required,
  validate,
} from '@angular/forms/signals';
import { RECIPE_API, PatchRecipe } from '@app/core/api/recipe-api';
import { BOOK_API, BookApi } from '@app/core/api/book-api';
import { BookCatalogService } from '@app/core/books/book-catalog.service';
import { Book, normalizeBookName } from '@app/core/models/book';
import { USER_API } from '@app/core/api/user-api';
import { AuthService } from '@app/core/auth/auth.service';
import { Recipe, Unit } from '@app/core/models/recipe';
import { ApiErrorResponse } from '@app/core/api/api-error';
import {
  RecipeDeletionCancelledError,
  RecipeDeletionCoordinator,
} from '@app/core/recipes/recipe-deletion-coordinator';
import { ToastService } from '@app/core/toast/toast.service';
import { SaveIndicator, SaveStatus } from '@shared/ui/save-indicator/save-indicator';
import { UserBadge } from '@shared/ui/user-badge/user-badge';
import { BookBadge } from '@shared/ui/book-badge/book-badge';
import { BookPicker } from '@shared/ui/book-picker/book-picker';
import { BookModal, BookModalValue } from '@shared/ui/book-modal/book-modal';

const TITLE_MAX = 80;
const INGREDIENT_NAME_MAX = 60;
const INGREDIENT_NAME_MESSAGE = 'Enter an ingredient name.';
const MIN_QUANTITY = 0.0001;
const AUTO_SAVE_MS = 800;
const TOUCH_ACTIONS_VIEWPORT_MARGIN = 8;
const TOUCH_ACTIONS_PANEL_WIDTH = 160;
const TOUCH_ACTIONS_PANEL_HEIGHT = 140;
const UNITS: Unit[] = ['g', 'kg', 'mg', 'cup', 'tsp', 'tbsp', 'u', 'l', 'ml'];

export type EditPart = 'title' | 'portion' | 'ingredients' | 'steps';

export type TouchActionsTarget =
  { part: 'ingredient'; index: number } | { part: 'step'; index: number } | null;

interface PendingSave {
  part: EditPart;
  timer: ReturnType<typeof setTimeout>;
}

interface TouchActionsPosition {
  top: number;
  left: number;
}

type TouchActionsAnchor =
  HTMLElement | EventTarget | Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left'>;

@Component({
  selector: 'app-recipe-detail',
  imports: [
    RouterLink,
    FormField,
    SaveIndicator,
    UserBadge,
    BookBadge,
    BookPicker,
    BookModal,
    LucideArrowDown,
    LucideArrowUp,
    LucideEllipsis,
    LucidePencil,
    LucideLoaderCircle,
    LucideTrash2,
    LucideX,
  ],
  templateUrl: './recipe-detail.html',
  host: {
    'data-test': 'recipe-detail',
    '(document:keydown.escape)': 'onDocumentEscape($event)',
    '(document:pointerdown)': 'onDocumentPointerDown($event)',
    '(window:scroll)': 'onTouchActionsScroll()',
  },
})
export default class RecipeDetail {
  private readonly api = inject(RECIPE_API);
  private readonly bookApi = inject<BookApi>(BOOK_API);
  readonly bookCatalog = inject(BookCatalogService);
  private readonly userApi = inject(USER_API);
  readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly deletionCoordinator = inject(RecipeDeletionCoordinator);
  private readonly toast = inject(ToastService);

  readonly id = input.required<string>();

  private readonly attachedBooksState = signal<readonly Book[]>([]);
  readonly attachedBooksError = signal<string | null>(null);
  private attachedHydrationGeneration = 0;
  private readonly attachedHydrationWaiters = new Map<number, () => void>();
  private relationshipMutationsBlocked = false;

  readonly recipeResource = resource({
    params: () => this.id(),
    loader: ({ params, abortSignal }) => this.api.getRecipeById(params, abortSignal),
  });

  readonly attachedBooksResource = resource({
    params: () => ({
      id: this.id(),
      session: this.currentSessionGeneration(),
      userId: this.auth.userId(),
      recipeId: this.recipeResource.error() ? undefined : this.recipeResource.value()?.id,
    }),
    loader: async ({ params, abortSignal }) => {
      const generation = this.attachedHydrationGeneration;
      try {
        await this.auth.waitForReady();
        if (
          abortSignal.aborted ||
          !this.auth.isAuthenticated() ||
          params.recipeId !== params.id ||
          params.session !== this.currentSessionGeneration() ||
          params.userId !== this.auth.userId()
        )
          return [];

        const books = new Map<string, Book>();
        let cursor: string | undefined;
        try {
          do {
            const page = await this.bookApi.getRecipeBooks(params.id, 20, cursor, abortSignal);
            if (
              abortSignal.aborted ||
              !this.auth.isAuthenticated() ||
              params.session !== this.currentSessionGeneration() ||
              params.userId !== this.auth.userId() ||
              this.id() !== params.id ||
              generation !== this.attachedHydrationGeneration
            )
              return [];
            for (const book of page.books) if (book.status === 'ACTIVE') books.set(book.id, book);
            // Cursor presence, not the number of hydrated active books, controls pagination.
            cursor = page.cursor;
          } while (cursor !== undefined);
        } catch (error) {
          if (error instanceof ApiErrorResponse && error.status === 404) return [];
          if (!abortSignal.aborted && generation === this.attachedHydrationGeneration) {
            this.attachedBooksError.set('Could not load attached books.');
          }
          return [];
        }
        if (generation !== this.attachedHydrationGeneration) return [];
        this.attachedBooksError.set(null);
        this.attachedBooksState.set([...books.values()]);
        return [...books.values()];
      } finally {
        this.finishAttachedHydration(generation);
      }
    },
  });

  readonly authorResource = resource({
    params: ({ chain }) => chain(this.recipeResource)?.userId,
    loader: ({ params, abortSignal }) =>
      params ? this.userApi.getUserById(params, abortSignal) : Promise.resolve(undefined),
  });

  private _isNew = false;
  readonly isOwner = computed(() => {
    if (this.recipeResource.error()) return false;
    const recipe = this.recipeResource.value();
    const userId = this.auth.userId();
    return (
      !!recipe &&
      recipe.status === 'ACTIVE' &&
      !!userId &&
      recipe.userId === userId &&
      !this.isDeleting()
    );
  });
  readonly isRecipeOwner = computed(() => {
    if (this.recipeResource.error()) return false;
    const recipe = this.recipeResource.value();
    const userId = this.auth.userId();
    return !!recipe && !!userId && recipe.userId === userId;
  });
  readonly canDelete = computed(() => {
    if (this.recipeResource.error()) return false;
    return this.isRecipeOwner() && this.recipeResource.value()?.status === 'ACTIVE';
  });

  /** The part currently being inline-edited, or null for the read-only view. */
  readonly editingPart = signal<EditPart | null>(null);
  /** Index of the step whose in-place editor is open, or null. Steps edit per-row, never as a block. */
  readonly editingStepIndex = signal<number | null>(null);
  /** Index of the ingredient row whose in-place editor is open, or null. */
  readonly editingIngredientIndex = signal<number | null>(null);
  /** Part that produced the current backendError — lets the steps chrome stay visible after a failed structural save with no editor open. */
  readonly backendErrorPart = signal<EditPart | null>(null);
  readonly saveStatus = signal<SaveStatus>('idle');
  readonly isDeleting = signal(false);
  readonly deleteError = signal<string | null>(null);
  /** Part with an in-flight PATCH — drives per-part "Saving…" text and disables controls. */
  readonly savingPart = signal<EditPart | null>(null);
  readonly backendError = signal<string | null>(null);
  readonly touchActionsTarget = signal<TouchActionsTarget>(null);
  readonly touchActionsPosition = signal<TouchActionsPosition | null>(null);
  readonly recipeActionsOpen = signal(false);
  readonly recipeActionsPosition = signal<TouchActionsPosition | null>(null);
  readonly bookModalOpen = signal(false);
  readonly bookModalBusy = signal(false);
  readonly bookModalError = signal<string | null>(null);
  readonly relationshipErrors = signal<Readonly<Record<string, string>>>({});
  readonly pendingBookIds = signal<ReadonlySet<string>>(new Set());
  private readonly relationshipOperations = new Map<
    string,
    { desired: boolean; promise: Promise<void> }
  >();
  private relationshipGeneration = 0;
  private recipeActionsTrigger: HTMLElement | null = null;
  private deleteTargetUserId: string | null = null;
  private deleteTargetSessionGeneration = 0;

  /** 404 = missing recipe OR cross-user access — backend never distinguishes (doc/api-reference.md GET /recipes/{id}). */
  isNotFoundError(err: unknown): boolean {
    return err instanceof ApiErrorResponse && err.status === 404;
  }

  isPendingDelete(): boolean {
    if (this.recipeResource.error()) return false;
    return this.recipeResource.value()?.status === 'PENDING_DELETE';
  }

  async deleteRecipe(): Promise<void> {
    if (!this.canDelete() || this.isDeleting()) return;

    const id = this.id();
    const title = this.recipeResource.value()?.title ?? 'recipe';
    const operation = ++this.operationGeneration;
    this.deleteTargetUserId = this.auth.userId();
    this.deleteTargetSessionGeneration = this.currentSessionGeneration();
    this.isDeleting.set(true);
    this.deleteError.set(null);

    const relationshipWait = this.blockRelationshipMutations();

    const flushSucceeded = await this.flushBeforeDelete();
    await relationshipWait;
    if (!this.isCurrentOperation(id, operation)) {
      this.relationshipMutationsBlocked = false;
      return;
    }
    if (!flushSucceeded) {
      this.isDeleting.set(false);
      this.relationshipMutationsBlocked = false;
      return;
    }

    try {
      await this.deletionCoordinator.delete({
        kind: 'recipe',
        id,
        title,
        request: () => this.api.deleteRecipe(id),
      });
      if (!this.isCurrentOperation(id, operation)) return;
      await this.router.navigate(['/recipes']);
    } catch (error) {
      if (!this.isCurrentOperation(id, operation)) return;
      if (error instanceof RecipeDeletionCancelledError) return;
      if (error instanceof ApiErrorResponse && error.status === 404) {
        await this.router.navigate(['/recipes']);
        return;
      }
      if (error instanceof ApiErrorResponse && error.status === 400) {
        this.toast.showError(
          `Couldn't delete “${title}”. The delete operation is no longer available.`,
        );
        return;
      }
      this.deleteError.set("Couldn't delete the recipe. Try again.");
    } finally {
      if (this.isCurrentOperation(id, operation)) {
        this.isDeleting.set(false);
        this.relationshipMutationsBlocked = false;
      }
    }
  }

  private blockRelationshipMutations(): Promise<void> {
    this.relationshipMutationsBlocked = true;
    const pending = [...this.relationshipOperations.values()].map(({ promise }) => promise);
    this.invalidateRelationshipOperations();
    return Promise.allSettled(pending).then(() => undefined);
  }

  private isCurrentOperation(id: string, operation: number): boolean {
    const current =
      !this.destroyed &&
      this.id() === id &&
      operation === this.operationGeneration &&
      this.auth.isAuthenticated() &&
      this.auth.userId() === this.deleteTargetUserId &&
      this.currentSessionGeneration() === this.deleteTargetSessionGeneration;
    return current;
  }

  private async flushBeforeDelete(): Promise<boolean> {
    const pending = this.pendingSave;
    const activePart = this.activeEditorPart();
    if (pending) {
      clearTimeout(pending.timer);
      this.pendingSave = null;
      if (pending.part === 'ingredients' && !this.areIngredientsValid()) {
        this.saveStatus.set('error');
        this.backendErrorPart.set('ingredients');
        this.backendError.set(INGREDIENT_NAME_MESSAGE);
        return false;
      }
      void this.doSave(pending.part, this.buildPatch(pending.part), { allowDuringDelete: true });
    } else if (activePart) {
      if (activePart === 'ingredients' && !this.areIngredientsValid()) {
        this.saveStatus.set('error');
        this.backendErrorPart.set('ingredients');
        this.backendError.set(INGREDIENT_NAME_MESSAGE);
        return false;
      }
      const patch = this.buildPatch(activePart);
      if (this.savingPart() !== activePart && this.isPartDirty(activePart, patch)) {
        void this.doSave(activePart, patch, { allowDuringDelete: true });
      }
    }

    this.editingPart.set(null);
    this.editingStepIndex.set(null);
    this.editingIngredientIndex.set(null);
    this.closeTouchActions({ restoreFocus: false });

    await this.saveQueue;
    return this.saveStatus() !== 'error' && !this.backendError() && this.auth.isAuthenticated();
  }

  private loginRedirected = false;
  private pendingSave: PendingSave | null = null;
  private savedTimeout: ReturnType<typeof setTimeout> | null = null;
  private saveGeneration = 0;
  private operationGeneration = 0;
  private destroyed = false;
  private focusTouchAfterEditorClose: Exclude<TouchActionsTarget, null> | null = null;
  private initialFocusRouteId: string | null = null;

  readonly editModel = signal<Recipe>(this.emptyRecipe());

  readonly recipeForm = form(this.editModel, (path) => {
    required(path.title);
    maxLength(path.title, TITLE_MAX);
    required(path.portion_number);
    min(path.portion_number, 1);
    applyEach(path.ingredients, (ing) => {
      required(ing.name);
      maxLength(ing.name, INGREDIENT_NAME_MAX);
      validate(ing.name, ({ value }) =>
        value().trim().length > 0
          ? undefined
          : { kind: 'ingredientName', message: INGREDIENT_NAME_MESSAGE },
      );
      required(ing.quantity);
      min(ing.quantity, MIN_QUANTITY);
      validate(ing.quantity, ({ value }) =>
        Number.isFinite(value()) && value() >= MIN_QUANTITY
          ? undefined
          : { kind: 'quantity', message: 'Enter a finite quantity greater than 0.' },
      );
      validate(ing.unit, ({ value }) =>
        UNITS.includes(value() as Unit)
          ? undefined
          : { kind: 'unit', message: 'Choose a valid unit.' },
      );
    });
    applyEach(path.steps, (step) => {
      required(step);
    });
  });

  readonly titleMax = TITLE_MAX;
  readonly units = UNITS;
  readonly titleLength = computed(() => this.editModel().title.length);
  readonly titleInput = viewChild<ElementRef<HTMLInputElement>>('titleInput');
  readonly currentIngredients = computed(() => {
    if (this.recipeResource.error()) return [];
    const recipe = this.recipeResource.value();
    return this.hasLiveIngredientsDraft()
      ? (this.editModel().ingredients ?? [])
      : (recipe?.ingredients ?? []);
  });
  readonly displayedIngredients = computed(() => this.currentIngredients());
  readonly displayedSteps = computed(() => {
    if (this.recipeResource.error()) return [];
    const recipe = this.recipeResource.value();
    if (!recipe) return [];

    const hasLiveStepsDraft =
      this.editingStepIndex() !== null ||
      this.savingPart() === 'steps' ||
      this.backendErrorPart() === 'steps';
    return hasLiveStepsDraft ? this.editModel().steps : (recipe.steps ?? []);
  });

  constructor() {
    const nav = this.router.currentNavigation();
    this._isNew = !!nav?.extras?.state?.['isNew'];

    effect(() => {
      const err = this.recipeResource.error();
      if (err) {
        this.title.setTitle(
          this.isNotFoundError(err) ? 'Recipe not found · LeafOak' : 'Recipe unavailable · LeafOak',
        );
        return;
      }
      const recipe = this.recipeResource.value();
      if (this.recipeResource.isLoading()) {
        this.title.setTitle('Loading · LeafOak');
        return;
      }
      if (recipe) {
        this.title.setTitle(`${recipe.title} · LeafOak`);
      } else {
        this.title.setTitle('Recipe not found · LeafOak');
      }
    });

    effect(() => {
      const id = this.id();
      const error = this.recipeResource.error();
      const recipe = error ? undefined : this.recipeResource.value();
      const settled = !this.recipeResource.isLoading() && (!!recipe || !!error);
      if (!settled || this.initialFocusRouteId === id) return;
      this.initialFocusRouteId = id;
      queueMicrotask(() => {
        const host = this.host.nativeElement as HTMLElement;
        (host.querySelector('[data-test="recipe-detail-heading"]') as HTMLElement | null)?.focus();
      });
    });

    // New-recipe flow: land with the title already open for the owner.
    effect(() => {
      if (this.recipeResource.error()) {
        return;
      }
      const recipe = this.recipeResource.value();
      if (recipe && this._isNew && this.isOwner() && this.editingPart() === null) {
        this._isNew = false;
        this.startEditing('title');
      }
    });

    // GET /recipes/{id} is now authenticated (doc/api-reference.md). A 401 that
    // survives the API layer's refresh-and-retry means the session is genuinely
    // gone — send the user through login; authReturnPath restores this deep link.
    // loginRedirected guards against re-entering authorize() if the error signal
    // re-fires before navigation unmounts this component.
    effect(() => {
      const err = this.recipeResource.error();
      if (err instanceof ApiErrorResponse && err.status === 401 && !this.loginRedirected) {
        this.loginRedirected = true;
        this.auth.login();
      }
    });

    // Same-route param changes reuse this component instance (lazy loadComponent
    // route: /recipes/7 → /recipes/8 only updates the id input). Reset the edit
    // state machine whenever the id changes so a debounce timer or queued save
    // from the previous recipe can never target the new id with the old draft.
    effect(() => {
      this.id();
      untracked(() => {
        this.operationGeneration++;
        if (this.pendingSave) {
          clearTimeout(this.pendingSave.timer);
          this.pendingSave = null;
        }
        if (this.savedTimeout) {
          clearTimeout(this.savedTimeout);
          this.savedTimeout = null;
        }
        this.editingPart.set(null);
        this.editingStepIndex.set(null);
        this.editingIngredientIndex.set(null);
        this.closeTouchActions({ restoreFocus: false });
        this.backendErrorPart.set(null);
        this.savingPart.set(null);
        this.saveStatus.set('idle');
        this.backendError.set(null);
        this.deleteError.set(null);
        this.isDeleting.set(false);
        this.closeRecipeActions({ restoreFocus: false });
        this.invalidateAttachedBooks();
      });
    });

    // Authentication can change while an ingredient editor is open. Drop its
    // draft and pending debounce immediately so the next render is read-only.
    effect(() => {
      if (this.isDeleting()) return;
      if (this.isRecipeOwner()) return;
      this.closeRecipeActions({ restoreFocus: false });
      this.invalidateAttachedBooks();
      if (this.touchActionsTarget() !== null) {
        this.closeTouchActions({ restoreFocus: false });
      }
      if (
        this.editingIngredientIndex() === null &&
        this.editingPart() !== 'ingredients' &&
        this.pendingSave?.part !== 'ingredients'
      ) {
        return;
      }
      this.clearIngredientEditorAfterOwnershipLoss();
    });

    effect(() => {
      if (this.auth.isAuthenticated()) return;
      this.operationGeneration++;
      this.isDeleting.set(false);
      this.invalidateAttachedBooks();
    });

    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.operationGeneration++;
      this.relationshipGeneration++;
      this.invalidateAttachedBooks();
      if (this.pendingSave) clearTimeout(this.pendingSave.timer);
      if (this.savedTimeout) clearTimeout(this.savedTimeout);
    });
  }

  readonly attachedBooks = computed(() => this.attachedBooksState());

  readonly attachedBookIds = computed(() => new Set(this.attachedBooks().map((book) => book.id)));

  private currentSessionGeneration(): number {
    return typeof this.auth.sessionGeneration === 'function' ? this.auth.sessionGeneration() : 0;
  }

  toggleRecipeActions(anchor?: EventTarget | null): void {
    if (!this.isRecipeOwner() || this.isDeleting()) return;
    if (this.recipeActionsOpen()) {
      this.closeRecipeActions();
      return;
    }
    this.recipeActionsTrigger = anchor instanceof HTMLElement ? anchor : null;
    this.recipeActionsOpen.set(true);
    this.recipeActionsPosition.set(
      anchor ? this.getTouchActionsPosition(anchor as HTMLElement) : null,
    );
    void this.bookCatalog.loadFirstPage();
  }

  closeRecipeActions(options: { restoreFocus?: boolean } = {}): void {
    const trigger = this.recipeActionsTrigger;
    this.recipeActionsOpen.set(false);
    this.recipeActionsPosition.set(null);
    this.recipeActionsTrigger = null;
    if (trigger && options.restoreFocus !== false) setTimeout(() => trigger.focus());
  }

  openBookPicker(): void {
    if (!this.isRecipeOwner() || this.isDeleting()) return;
    void this.bookCatalog.loadFirstPage();
  }

  closeBookModal(): void {
    if (!this.bookModalBusy()) this.bookModalOpen.set(false);
  }

  async createBook(value: BookModalValue): Promise<void> {
    if (this.bookModalBusy() || !this.isRecipeOwner()) return;
    const id = this.id();
    const generation = this.relationshipGeneration;
    const trimmedName = value.bookName.trim();
    const bookName = normalizeBookName(value.bookName);
    if (!bookName) {
      this.bookModalError.set('Book name is required.');
      return;
    }
    if (trimmedName.length > 256) {
      this.bookModalError.set('Book names can be at most 256 characters.');
      return;
    }
    this.bookModalBusy.set(true);
    this.bookModalError.set(null);
    try {
      const book = await this.bookApi.createBook({ ...value, bookName });
      if (this.destroyed || generation !== this.relationshipGeneration || this.id() !== id) return;
      this.bookCatalog.reconcile(book);
      this.bookModalOpen.set(false);
      await this.changeBookAttachment(book.id, true);
      if (
        generation === this.relationshipGeneration &&
        !this.destroyed &&
        !this.relationshipErrors()[book.id]
      )
        this.closeRecipeActions();
    } catch (error) {
      if (!this.destroyed && generation === this.relationshipGeneration) {
        this.bookModalError.set(
          error instanceof ApiErrorResponse && error.status === 409
            ? 'A book with this name already exists.'
            : "Couldn't create the book.",
        );
      }
    } finally {
      if (!this.destroyed && generation === this.relationshipGeneration)
        this.bookModalBusy.set(false);
    }
  }

  onBookCreateIntent(): void {
    if (!this.isRecipeOwner()) return;
    this.bookModalError.set(null);
    this.bookModalOpen.set(true);
  }

  onBookAttach(bookId: string): void {
    void this.changeBookAttachment(bookId, true);
  }

  onBookDetach(bookId: string): void {
    void this.changeBookAttachment(bookId, false);
  }

  private changeBookAttachment(bookId: string, attach: boolean): Promise<void> {
    if (!this.isRecipeOwner() || this.isDeleting() || this.relationshipMutationsBlocked)
      return Promise.resolve();
    const key = `${this.id()}:${bookId}`;
    const current = this.relationshipOperations.get(key);
    if (current?.desired === attach) return current.promise;
    const generation = this.relationshipGeneration;
    const id = this.id();
    const previous = current?.promise ?? Promise.resolve();
    const promise = previous
      .catch(() => undefined)
      .then(async () => {
        if (this.destroyed || generation !== this.relationshipGeneration || this.id() !== id)
          return;
        this.pendingBookIds.update((ids) => new Set(ids).add(bookId));
        this.relationshipErrors.update((errors) => {
          const next = { ...errors };
          delete next[bookId];
          return next;
        });
        try {
          if (attach) await this.bookApi.attachBook(id, bookId);
          else await this.bookApi.detachBook(id, bookId);
          if (this.destroyed || generation !== this.relationshipGeneration || this.id() !== id)
            return;
          await this.refreshAttachedBooks();
        } catch (error) {
          if (this.destroyed || generation !== this.relationshipGeneration || this.id() !== id)
            return;
          const message =
            error instanceof ApiErrorResponse && error.status === 404
              ? 'This book or recipe is no longer available.'
              : error instanceof ApiErrorResponse && error.status === 409
                ? 'This book attachment has changed. Try again.'
                : "Couldn't update this book attachment.";
          this.relationshipErrors.update((errors) => ({ ...errors, [bookId]: message }));
        } finally {
          if (generation === this.relationshipGeneration && this.id() === id) {
            this.pendingBookIds.update((ids) => {
              const next = new Set(ids);
              next.delete(bookId);
              return next;
            });
          }
        }
      });
    this.relationshipOperations.set(key, { desired: attach, promise });
    void promise.finally(() => {
      if (this.relationshipOperations.get(key)?.promise === promise)
        this.relationshipOperations.delete(key);
    });
    return promise;
  }

  private invalidateAttachedBooks(): void {
    this.invalidateRelationshipOperations();
    this.attachedBooksState.set([]);
    if (!this.destroyed && !this.isDeleting()) void this.refreshAttachedBooks();
  }

  private invalidateRelationshipOperations(): void {
    this.relationshipGeneration++;
    this.relationshipOperations.clear();
    this.pendingBookIds.set(new Set());
    this.relationshipErrors.set({});
  }

  private refreshAttachedBooks(): Promise<void> {
    if (this.destroyed) return Promise.resolve();
    const generation = ++this.attachedHydrationGeneration;
    this.attachedBooksState.set([]);
    this.attachedBooksError.set(null);
    let resolveRefresh!: () => void;
    const refresh = new Promise<void>((resolve) => (resolveRefresh = resolve));
    this.attachedHydrationWaiters.set(generation, resolveRefresh);
    this.attachedBooksResource.reload();
    return refresh;
  }

  retryAttachedBooks(): void {
    void this.refreshAttachedBooks();
  }

  private finishAttachedHydration(generation: number): void {
    const resolve = this.attachedHydrationWaiters.get(generation);
    if (!resolve) return;
    this.attachedHydrationWaiters.delete(generation);
    resolve();
  }

  toggleTouchActions(
    target: Exclude<TouchActionsTarget, null>,
    anchor?: TouchActionsAnchor | null,
  ): void {
    if (this.isDeleting()) return;
    if (
      this.touchActionsTarget()?.part === target.part &&
      this.touchActionsTarget()?.index === target.index
    ) {
      this.closeTouchActions({ restoreFocus: false });
      return;
    }
    this.touchActionsTarget.set(target);
    this.touchActionsPosition.set(anchor ? this.getTouchActionsPosition(anchor) : null);
  }

  closeTouchActions(options: { restoreFocus?: boolean } = {}): void {
    const target = untracked(() => this.touchActionsTarget());
    this.touchActionsTarget.set(null);
    this.touchActionsPosition.set(null);
    if (target && options.restoreFocus !== false) this.focusTouchActionsTrigger(target);
  }

  onTouchActionsScroll(): void {
    if (this.touchActionsTarget() !== null) this.closeTouchActions({ restoreFocus: false });
    if (this.recipeActionsOpen()) this.closeRecipeActions({ restoreFocus: false });
  }

  onDocumentEscape(event: Event): void {
    if (this.recipeActionsOpen()) {
      event.preventDefault();
      this.closeRecipeActions();
      return;
    }
    if (this.touchActionsTarget() === null) return;
    event.preventDefault();
    this.closeTouchActions();
  }

  onDocumentPointerDown(event: PointerEvent): void {
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (this.recipeActionsOpen() && !this.host.nativeElement.contains(target)) {
      this.closeRecipeActions();
      return;
    }
    if (this.touchActionsTarget() === null) return;
    if (this.host.nativeElement.contains(target)) return;
    this.closeTouchActions();
  }

  private getTouchActionsPosition(anchor: TouchActionsAnchor): TouchActionsPosition {
    const rect =
      anchor instanceof HTMLElement
        ? anchor.getBoundingClientRect()
        : (anchor as Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left'>);
    const viewportWidth = typeof window === 'undefined' ? 0 : window.innerWidth;
    const viewportHeight = typeof window === 'undefined' ? 0 : window.innerHeight;
    const margin = TOUCH_ACTIONS_VIEWPORT_MARGIN;
    const panelWidth = Math.min(TOUCH_ACTIONS_PANEL_WIDTH, Math.max(0, viewportWidth - margin * 2));
    const panelHeight = Math.min(
      TOUCH_ACTIONS_PANEL_HEIGHT,
      Math.max(0, viewportHeight - margin * 2),
    );
    const maxLeft = Math.max(margin, viewportWidth - panelWidth - margin);
    const maxTop = Math.max(margin, viewportHeight - panelHeight - margin);
    const belowTop = rect.bottom + margin;
    const aboveTop = rect.top - panelHeight - margin;
    const top = Math.min(Math.max(belowTop <= maxTop ? belowTop : aboveTop, margin), maxTop);
    const left = Math.min(Math.max(rect.right - panelWidth, margin), maxLeft);
    return { top, left };
  }

  private clearIngredientEditorAfterOwnershipLoss(): void {
    this.closeTouchActions({ restoreFocus: false });
    if (this.pendingSave?.part === 'ingredients') {
      clearTimeout(this.pendingSave.timer);
      this.pendingSave = null;
    }
    const recipe = this.recipeResource.value();
    if (recipe) this.editModel.set(this.cloneRecipe(recipe));
    this.editingIngredientIndex.set(null);
    if (this.editingPart() === 'ingredients') this.editingPart.set(null);
    if (this.backendErrorPart() === 'ingredients') {
      this.backendErrorPart.set(null);
      this.backendError.set(null);
    }
    this.saveStatus.set('idle');
  }

  async startEditing(part: EditPart): Promise<void> {
    if (!this.isOwner()) return;
    const recipe = this.recipeResource.value();
    if (!recipe) return;
    this.closeTouchActions({ restoreFocus: false });
    const id = this.id();
    if (this.activeEditorPart() !== null) {
      if (!(await this.closeAnyOtherEditor(part))) return;
      if (this.id() !== id) return;
    }
    if (part === 'ingredients' && this.savingPart() === 'ingredients') return;
    this.editModel.set(this.cloneRecipe(this.recipeResource.value() ?? recipe));
    this.editingStepIndex.set(null);
    this.editingIngredientIndex.set(null);
    this.editingPart.set(part);
    this.backendError.set(null);
    this.backendErrorPart.set(null);
    this.saveStatus.set('idle');
    setTimeout(() => this.focusFirstField(part), 0);
  }

  async startEditingStep(index: number): Promise<void> {
    if (!this.isOwner()) return;
    const recipe = this.recipeResource.value();
    if (!recipe) return;
    this.closeTouchActions({ restoreFocus: false });
    const id = this.id();
    // One step editor at a time; while one is open the other rows' triggers and
    // the structural rail stay mounted but inert (invisible/aria-hidden/
    // pointer-events-none), so index/draft races cannot occur. The triggers are
    // also inert while a steps save is in flight — a reorder could land the
    // editor on the wrong row after the merge (view indices are stale vs the
    // live draft).
    if (this.editingStepIndex() !== null) return;
    if (this.activeEditorPart() !== null) {
      if (!(await this.closeAnyOtherEditor('steps'))) return;
      if (this.id() !== id) return;
    }
    if (this.activeEditorPart() !== null || this.savingPart() === 'ingredients') return;
    // Clone the server-confirmed recipe into the model FIRST — editModel is not
    // populated until an editor opens, so only the clone carries the live step
    // count the vanished-row guard below must compare against.
    this.editModel.set(this.cloneRecipe(this.recipeResource.value() ?? recipe));
    if (index >= this.editModel().steps.length) {
      this.closeStepEditor(); // the row vanished while we waited — focus falls back to the last trigger
      return;
    }
    this.editingStepIndex.set(index);
    this.editingIngredientIndex.set(null);
    this.backendError.set(null);
    this.backendErrorPart.set(null);
    this.saveStatus.set('idle');
    // Focus + auto-grow after the editor's first render. Double-rAF runs before
    // the browser paints, so multi-line steps never flash one clipped frame;
    // setTimeout is the jsdom-safe fallback (the spec's wait(50) covers both).
    const grow = () => {
      const ta = this.host.nativeElement.querySelector(
        '[data-test="step-content"]',
      ) as HTMLTextAreaElement | null;
      ta?.focus();
      if (ta) this.autoGrowTextarea(ta);
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(grow));
    } else {
      setTimeout(grow, 0);
    }
  }

  async startEditingIngredient(index: number): Promise<void> {
    if (!this.isOwner() || this.editingIngredientIndex() !== null) return;
    if (this.savingPart() === 'ingredients') return;
    const recipe = this.recipeResource.value();
    if (!recipe) return;
    this.closeTouchActions({ restoreFocus: false });
    const id = this.id();
    if (!(await this.closeAnyOtherEditor('ingredients'))) return;
    if (
      this.id() !== id ||
      !this.isOwner() ||
      this.activeEditorPart() !== null ||
      this.savingPart() === 'ingredients'
    ) {
      return;
    }
    this.editModel.set(this.cloneRecipe(this.recipeResource.value() ?? recipe));
    if (index >= this.currentIngredients().length || index < 0) return;
    this.editingPart.set(null);
    this.editingStepIndex.set(null);
    this.editingIngredientIndex.set(index);
    this.backendError.set(null);
    this.backendErrorPart.set(null);
    this.saveStatus.set('idle');
    this.focusIngredientField(index);
  }

  /** Flush whatever save is pending, refusing invalid ingredient drafts. */
  private flushPendingSave(): boolean {
    const pending = this.pendingSave;
    if (!pending) return true;
    clearTimeout(pending.timer);
    this.pendingSave = null;
    if (pending.part === 'ingredients' && !this.areIngredientsValid()) {
      this.saveStatus.set('idle');
      return false;
    }
    void this.doSave(pending.part, this.buildPatch(pending.part));
    return true;
  }

  /** True while a steps draft is live: an editor is open or a steps save is pending/in-flight. */
  private hasLiveStepsDraft(): boolean {
    return (
      this.editingStepIndex() !== null ||
      this.pendingSave?.part === 'steps' ||
      this.savingPart() === 'steps'
    );
  }

  /** True while an ingredient draft is live, including a failed save awaiting retry. */
  private hasLiveIngredientsDraft(): boolean {
    return (
      this.editingIngredientIndex() !== null ||
      this.editingPart() === 'ingredients' ||
      this.savingPart() === 'ingredients' ||
      this.backendErrorPart() === 'ingredients'
    );
  }

  private activeEditorPart(): EditPart | null {
    if (this.editingPart() !== null) return this.editingPart();
    if (this.editingStepIndex() !== null) return 'steps';
    if (this.editingIngredientIndex() !== null) return 'ingredients';
    return null;
  }

  private areIngredientsValid(): boolean {
    const ingredients = this.editModel().ingredients ?? [];
    return ingredients.every((_, index) => this.isIngredientRowValid(index));
  }

  /**
   * Switches the single active editor. A failed flush deliberately leaves the
   * current editor mounted so its draft remains available for correction.
   */
  private async closeAnyOtherEditor(nextPart: EditPart): Promise<boolean> {
    const activePart = this.activeEditorPart();
    if (activePart === null || activePart === nextPart) return true;
    const id = this.id();
    if (!this.flushPendingSave()) return false;
    await this.saveQueue;
    if (this.id() !== id) return false;
    if (this.backendErrorPart() === activePart) return false;
    this.editingPart.set(null);
    this.editingStepIndex.set(null);
    this.editingIngredientIndex.set(null);
    this.backendError.set(null);
    this.backendErrorPart.set(null);
    this.saveStatus.set('idle');
    return true;
  }

  private async closeOtherPartEditor(): Promise<boolean> {
    return this.closeAnyOtherEditor('steps');
  }

  /** Clone with normalized collection arrays — API responses may omit either array. */
  private cloneRecipe(r: Recipe): Recipe {
    return structuredClone({ ...r, ingredients: r.ingredients ?? [], steps: r.steps ?? [] });
  }

  /** Re-clone the edit model from server-confirmed state unless a steps draft is live. */
  private ensureFreshStepModel(): void {
    if (this.hasLiveStepsDraft()) return;
    const recipe = this.recipeResource.value();
    if (recipe) this.editModel.set(this.cloneRecipe(recipe));
  }

  private ensureFreshIngredientModel(): void {
    // Structural actions always start from the last server-confirmed collection.
    // A failed optimistic mutation remains in editModel while its banner is shown.
    const recipe = this.recipeResource.value();
    if (recipe) this.editModel.set(this.cloneRecipe(recipe));
  }

  private focusFirstField(part: EditPart): void {
    const host = this.host.nativeElement as HTMLElement;
    if (part === 'title') {
      this.titleInput()?.nativeElement.focus();
      return;
    }
    if (part === 'portion') {
      (host.querySelector('#recipe-portion') as HTMLElement | null)?.focus();
      return;
    }
    // Ingredients only — steps are per-row editors focused by startEditingStep.
    // Empty editors (fresh recipe) have no rows: fall back to the "+ Add" button
    // so keyboard focus never lands on <body> (WCAG 2.4.3 focus order, 2.1.1 keyboard).
    (
      (host.querySelector(
        '[data-test="ingredient-row"] [data-test="ingredient-name"]',
      ) as HTMLElement | null) ??
      (host.querySelector('[data-test="add-ingredient"]') as HTMLElement | null)
    )?.focus();
  }

  /**
   * Closes the editor and returns focus to the part's view-mode edit trigger —
   * the title button for title, the Edit button for every other part.
   */
  private closeEditor(part: EditPart): void {
    if (this.editingPart() !== part) return;
    this.editingPart.set(null);
    // Re-query after re-render: the view-mode button is destroyed while the
    // editor is open, so a captured reference would be disconnected.
    setTimeout(() => {
      (
        this.host.nativeElement.querySelector(`[data-test="edit-${part}"]`) as HTMLElement | null
      )?.focus();
    }, 0);
  }

  /** View-mode → edit affordance for a part while another part is being edited. */
  isEditing(part: EditPart): boolean {
    return this.editingPart() === part;
  }

  onFieldChange(part: EditPart): void {
    if (this.isDeleting()) return;
    this.scheduleSave(part);
  }

  finishEditing(part: EditPart): void {
    if (this.isDeleting()) return;
    if (part === 'ingredients' && !this.isOwner()) return;
    if (part === 'ingredients' && this.editingIngredientIndex() !== null) {
      this.finishEditingIngredient();
      return;
    }
    if (this.pendingSave?.part === part) {
      clearTimeout(this.pendingSave.timer);
      this.pendingSave = null;
    }
    const patch = this.buildPatch(part);
    if (this.isPartDirty(part, patch)) {
      void this.doSave(part, patch, { closeOnSuccess: true });
    } else {
      this.closeEditor(part);
    }
  }

  /**
   * Discards the in-progress draft for a part (cancelling the pending debounce),
   * restores the edit model from the last server-confirmed value, and closes the
   * editor. Esc in the title input calls this with 'title'. An already in-flight
   * PATCH cannot be retracted — the server's result still lands (source of truth).
   */
  cancelEditing(part: EditPart): void {
    if (this.isDeleting()) return;
    if (part === 'ingredients' && this.editingIngredientIndex() !== null) {
      this.cancelEditingIngredient();
      return;
    }
    if (this.editingPart() !== part) return;
    if (this.pendingSave?.part === part) {
      clearTimeout(this.pendingSave.timer);
      this.pendingSave = null;
    }
    const recipe = this.recipeResource.value();
    if (recipe) this.editModel.set(structuredClone(recipe));
    this.saveStatus.set('idle');
    this.backendError.set(null);
    this.closeEditor(part);
  }

  finishEditingStep(): void {
    if (this.isDeleting()) return;
    if (this.editingStepIndex() === null) return;
    if (this.pendingSave?.part === 'steps') {
      clearTimeout(this.pendingSave.timer);
      this.pendingSave = null;
    }
    const patch = this.buildPatch('steps');
    if (this.isPartDirty('steps', patch)) {
      void this.doSave('steps', patch, { closeOnSuccess: true });
    } else {
      this.closeStepEditor();
    }
  }

  /**
   * Discards the in-progress step draft (cancelling the pending debounce),
   * restores the edit model from the last server-confirmed value, and closes the
   * editor. Esc in a step textarea calls this. An already in-flight PATCH cannot
   * be retracted — the server's result still lands (source of truth).
   */
  cancelEditingStep(): void {
    if (this.isDeleting()) return;
    if (this.editingStepIndex() === null) return;
    if (this.pendingSave?.part === 'steps') {
      clearTimeout(this.pendingSave.timer);
      this.pendingSave = null;
    }
    const recipe = this.recipeResource.value();
    if (recipe) this.editModel.set(this.cloneRecipe(recipe));
    this.saveStatus.set('idle');
    this.backendError.set(null);
    this.backendErrorPart.set(null);
    this.closeStepEditor();
  }

  // Angular 22 types `$event` for an `(keydown.enter)` binding as the base
  // `Event`, not `KeyboardEvent`, so the parameter widens to Event (KeyboardEvent
  // extends Event — any caller passing a real KeyboardEvent still works).
  onStepKeydownEnter(event: Event): void {
    if (this.isDeleting()) return;
    const e = event as KeyboardEvent;
    if (e.shiftKey) return; // Shift+Enter inserts a newline; the editor stays open
    event.preventDefault(); // plain Enter would insert a newline in a textarea
    this.finishEditingStep();
  }

  onStepInput(event: Event): void {
    if (this.isDeleting()) return;
    this.onFieldChange('steps');
    this.autoGrowTextarea(event.target as HTMLTextAreaElement);
  }

  /** Grows the textarea to fit its content so the row height never changes on edit. */
  private autoGrowTextarea(el: HTMLTextAreaElement): void {
    el.style.height = 'auto';
    if (el.scrollHeight > 0) el.style.height = `${el.scrollHeight}px`;
  }

  /**
   * Focuses the step trigger at `index` (or the last trigger, or "+ Add step").
   * Runs in a double requestAnimationFrame so the re-query happens AFTER the
   * re-render — a setTimeout(0) would fire before the zoneless render and query
   * the stale DOM (the edited row's textarea is still mounted, or the removed
   * row's buttons still exist), focusing the wrong element.
   */
  private focusStepTrigger(index?: number): void {
    const focus = () => {
      const triggers = this.host.nativeElement.querySelectorAll('[data-test="edit-step"]');
      const fallback = triggers[triggers.length - 1] as HTMLElement | undefined;
      const target =
        index !== undefined && index < triggers.length
          ? (triggers[index] as HTMLElement)
          : fallback;
      if (target) target.focus();
      else
        (
          this.host.nativeElement.querySelector('[data-test="add-step"]') as HTMLElement | null
        )?.focus();
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(focus));
    } else {
      setTimeout(focus, 0);
    }
  }

  /** Closes the per-row step editor and returns focus to the edited row's trigger. */
  private closeStepEditor(): void {
    const index = this.editingStepIndex();
    this.editingStepIndex.set(null);
    this.focusStepTrigger(index ?? undefined);
  }

  private focusIngredientField(index: number): void {
    const focus = () => {
      const rows = this.host.nativeElement.querySelectorAll('[data-test="ingredient-row"]');
      const field = rows[index]?.querySelector(
        '[data-test="ingredient-name"]',
      ) as HTMLElement | null;
      (
        field ??
        (this.host.nativeElement.querySelector(
          '[data-test="add-ingredient"]',
        ) as HTMLElement | null)
      )?.focus();
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(focus));
    } else {
      setTimeout(focus, 0);
    }
  }

  private focusIngredientTrigger(index?: number): void {
    const focus = () => {
      const triggers = this.host.nativeElement.querySelectorAll('[data-test="edit-ingredient"]');
      const fallback = triggers[triggers.length - 1] as HTMLElement | undefined;
      const target =
        index !== undefined && index < triggers.length
          ? (triggers[index] as HTMLElement)
          : fallback;
      if (target) target.focus();
      else
        (
          this.host.nativeElement.querySelector(
            '[data-test="add-ingredient"]',
          ) as HTMLElement | null
        )?.focus();
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(focus));
    } else {
      setTimeout(focus, 0);
    }
  }

  private focusTouchActionsTrigger(target: Exclude<TouchActionsTarget, null>): void {
    const focus = () => {
      const trigger = this.host.nativeElement.querySelector(
        `[data-test="touch-actions-trigger"][data-part="${target.part}"][data-index="${target.index}"], ` +
          `[data-test="${target.part}-touch-actions"][data-part="${target.part}"][data-index="${target.index}"]`,
      ) as HTMLElement | null;
      trigger?.focus();
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(focus));
    } else {
      setTimeout(focus, 0);
    }
  }

  /** Focuses the same-index surviving touch disclosure, then the last one or Add. */
  private focusTouchActionTarget(part: 'ingredient' | 'step', index?: number): void {
    const focus = () => {
      const triggers = this.host.nativeElement.querySelectorAll(
        `[data-test="${part}-touch-actions"]`,
      );
      const target =
        index !== undefined && index < triggers.length
          ? (triggers[index] as HTMLElement)
          : (triggers[triggers.length - 1] as HTMLElement | undefined);
      if (target) {
        target.focus();
        return;
      }
      (
        this.host.nativeElement.querySelector(`[data-test="add-${part}"]`) as HTMLElement | null
      )?.focus();
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(focus));
    } else {
      setTimeout(focus, 0);
    }
  }

  private closeIngredientEditor(): void {
    const index = this.editingIngredientIndex();
    const touchTarget = this.focusTouchAfterEditorClose;
    this.focusTouchAfterEditorClose = null;
    this.editingIngredientIndex.set(null);
    if (touchTarget) this.focusTouchActionTarget(touchTarget.part, touchTarget.index);
    else this.focusIngredientTrigger(index ?? undefined);
  }

  private closePartEditor(part: EditPart): void {
    if (part === 'steps') this.closeStepEditor();
    else if (part === 'ingredients' && this.editingIngredientIndex() !== null) {
      this.closeIngredientEditor();
    } else this.closeEditor(part);
  }

  async onIngredientAdd(): Promise<void> {
    if (!this.isOwner() || this.editingIngredientIndex() !== null || this.savingPart() !== null) {
      return;
    }
    this.closeTouchActions({ restoreFocus: false });
    const recipe = this.recipeResource.value();
    if (!recipe) return;
    const id = this.id();
    if (!(await this.closeAnyOtherEditor('ingredients'))) {
      if (this.id() === id && this.isOwner()) this.focusTouchActionTarget('ingredient');
      return;
    }
    if (
      this.id() !== id ||
      !this.isOwner() ||
      this.activeEditorPart() !== null ||
      this.savingPart() !== null
    ) {
      return;
    }
    this.editModel.set(this.cloneRecipe(this.recipeResource.value() ?? recipe));
    this.editModel.update((m) => ({
      ...m,
      ingredients: [...m.ingredients, { name: '', quantity: 1, unit: 'g' as Unit }],
    }));
    const index = this.editModel().ingredients.length - 1;
    this.editingPart.set(null);
    this.editingStepIndex.set(null);
    this.editingIngredientIndex.set(index);
    this.focusTouchAfterEditorClose = { part: 'ingredient', index };
    this.saveStatus.set('idle');
    this.focusIngredientField(index);
  }

  onIngredientInput(): void {
    if (this.isDeleting() || !this.isOwner() || this.editingIngredientIndex() === null) return;
    this.scheduleSave('ingredients', () => {
      const index = this.editingIngredientIndex();
      return this.isOwner() && index !== null && this.isIngredientRowValid(index);
    });
  }

  onIngredientKeydownEnter(event: Event): void {
    if (this.isDeleting()) return;
    const e = event as KeyboardEvent;
    if (e.isComposing) return;
    event.preventDefault();
    this.finishEditingIngredient();
  }

  onIngredientKeydownEscape(): void {
    if (this.isDeleting()) return;
    this.cancelEditingIngredient();
  }

  finishEditingIngredient(): void {
    if (this.isDeleting()) return;
    const index = this.editingIngredientIndex();
    if (!this.isOwner() || index === null || !this.isIngredientRowValid(index)) return;
    if (this.pendingSave?.part === 'ingredients') {
      clearTimeout(this.pendingSave.timer);
      this.pendingSave = null;
    }
    const patch = this.buildPatch('ingredients');
    if (this.isPartDirty('ingredients', patch)) {
      void this.doSave('ingredients', patch, { closeOnSuccess: true });
    } else {
      this.closeIngredientEditor();
    }
  }

  cancelEditingIngredient(): void {
    if (this.isDeleting()) return;
    if (this.editingIngredientIndex() === null) return;
    if (this.pendingSave?.part === 'ingredients') {
      clearTimeout(this.pendingSave.timer);
      this.pendingSave = null;
    }
    const recipe = this.recipeResource.value();
    if (recipe) this.editModel.set(this.cloneRecipe(recipe));
    this.saveStatus.set('idle');
    this.backendError.set(null);
    this.backendErrorPart.set(null);
    this.closeIngredientEditor();
  }

  private isIngredientRowValid(index: number): boolean {
    const ingredient = this.recipeForm.ingredients[index];
    if (!ingredient) return false;
    return (
      !ingredient.name().invalid() &&
      !ingredient.quantity().invalid() &&
      !ingredient.unit().invalid()
    );
  }

  async onIngredientRemove(index: number): Promise<void> {
    if (!this.isOwner() || this.editingIngredientIndex() !== null || this.savingPart() !== null) {
      return;
    }
    this.closeTouchActions({ restoreFocus: false });
    const ingredients = this.currentIngredients();
    if (index < 0 || index >= ingredients.length || ingredients.length <= 1) return;
    const id = this.id();
    if (!(await this.closeAnyOtherEditor('ingredients'))) return;
    if (
      this.id() !== id ||
      !this.isOwner() ||
      this.activeEditorPart() !== null ||
      this.savingPart() !== null
    ) {
      return;
    }
    this.ensureFreshIngredientModel();
    const current = this.currentIngredients();
    if (index < 0 || index >= current.length || current.length <= 1) return;
    this.editModel.update((m) => ({
      ...m,
      ingredients: m.ingredients.filter((_, i) => i !== index),
    }));
    const save = this.doSave('ingredients', this.buildPatch('ingredients'));
    this.focusTouchActionTarget('ingredient', index);
    await save;
    if (
      this.id() !== id ||
      !this.isOwner() ||
      this.activeEditorPart() !== null ||
      this.savingPart() === 'ingredients'
    ) {
      return;
    }
    this.focusTouchActionTarget('ingredient', index);
  }

  async onIngredientMoveUp(index: number): Promise<void> {
    if (!this.isOwner() || this.editingIngredientIndex() !== null || this.savingPart() !== null) {
      return;
    }
    this.closeTouchActions({ restoreFocus: false });
    const ingredients = this.currentIngredients();
    if (index <= 0 || index >= ingredients.length) return;
    const id = this.id();
    if (!(await this.closeAnyOtherEditor('ingredients'))) return;
    if (
      this.id() !== id ||
      !this.isOwner() ||
      this.activeEditorPart() !== null ||
      this.savingPart() !== null
    ) {
      return;
    }
    this.ensureFreshIngredientModel();
    const current = this.currentIngredients();
    if (index <= 0 || index >= current.length) return;
    this.editModel.update((m) => {
      const next = [...m.ingredients];
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      return { ...m, ingredients: next };
    });
    void this.doSave('ingredients', this.buildPatch('ingredients')).then(() => {
      if (this.id() !== id || !this.isOwner()) return;
      this.focusTouchActionTarget('ingredient', index);
    });
  }

  async onIngredientMoveDown(index: number): Promise<void> {
    if (!this.isOwner() || this.editingIngredientIndex() !== null || this.savingPart() !== null) {
      return;
    }
    this.closeTouchActions({ restoreFocus: false });
    const ingredients = this.currentIngredients();
    if (index < 0 || index >= ingredients.length - 1) return;
    const id = this.id();
    if (!(await this.closeAnyOtherEditor('ingredients'))) return;
    if (
      this.id() !== id ||
      !this.isOwner() ||
      this.activeEditorPart() !== null ||
      this.savingPart() !== null
    ) {
      return;
    }
    this.ensureFreshIngredientModel();
    const current = this.currentIngredients();
    if (index < 0 || index >= current.length - 1) return;
    this.editModel.update((m) => {
      const next = [...m.ingredients];
      [next[index], next[index + 1]] = [next[index + 1], next[index]];
      return { ...m, ingredients: next };
    });
    void this.doSave('ingredients', this.buildPatch('ingredients')).then(() => {
      if (this.id() !== id || !this.isOwner()) return;
      this.focusTouchActionTarget('ingredient', index);
    });
  }

  async onStepAdd(): Promise<void> {
    if (!this.isOwner()) return;
    const recipe = this.recipeResource.value();
    if (!recipe) return;
    this.closeTouchActions({ restoreFocus: false });
    const id = this.id();
    if (this.editingStepIndex() !== null) return; // hidden while editing; defense in depth
    if (!(await this.closeOtherPartEditor())) {
      if (this.id() === id && this.isOwner()) this.focusTouchActionTarget('step');
      return;
    }
    // Route may have changed while the flushed save was in flight — never clone
    // the old recipe into the new route's editModel (a stale-draft PATCH with the
    // new id would corrupt the new recipe).
    if (this.id() !== id) return;
    if (!this.hasLiveStepsDraft()) {
      this.editModel.set(this.cloneRecipe(this.recipeResource.value() ?? recipe));
    }
    this.editModel.update((m) => ({ ...m, steps: [...(m.steps ?? []), ''] }));
    this.editingStepIndex.set(this.editModel().steps.length - 1);
    this.focusTouchAfterEditorClose = {
      part: 'step',
      index: this.editModel().steps.length - 1,
    };
    this.backendError.set(null);
    this.backendErrorPart.set(null);
    this.saveStatus.set('idle');
    // The new row is committed by its first keystroke or Enter (debounced).
    // An added row that stays empty simply never renders (empties are filtered).
    const grow = () => {
      const ta = this.host.nativeElement.querySelector(
        '[data-test="step-content"]',
      ) as HTMLTextAreaElement | null;
      if (ta) {
        ta.focus();
        this.autoGrowTextarea(ta);
      } else {
        (
          this.host.nativeElement.querySelector('[data-test="add-step"]') as HTMLElement | null
        )?.focus();
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(grow));
    } else {
      setTimeout(grow, 0);
    }
  }

  async onStepRemove(index: number): Promise<void> {
    if (!this.isOwner() || this.editingStepIndex() !== null) return;
    if (this.savingPart() === 'steps') return; // buttons are disabled in flight; defense in depth
    this.closeTouchActions({ restoreFocus: false });
    const id = this.id();
    if (!(await this.closeOtherPartEditor())) return;
    if (this.id() !== id) return;
    this.ensureFreshStepModel();
    if (this.editModel().steps.length <= 1 || index >= this.editModel().steps.length) return;
    this.editModel.update((m) => ({ ...m, steps: m.steps.filter((_, i) => i !== index) }));
    // Discrete action: PATCH now. The ✕/↑/↓ buttons are disabled while a steps
    // save is in flight (view indices are stale vs the live draft), so rapid
    // clicks serialize through saveQueue after each merge.
    const save = this.doSave('steps', this.buildPatch('steps'));
    // Interim focus: the removed row's ✕ button is about to be destroyed —
    // move focus to the trigger at the same index (or the last trigger /
    // "+ Add step") so keyboard focus never lands on <body> (WCAG 2.4.3).
    this.focusTouchActionTarget('step', index);
    // The view-mode list renders recipe.steps (the SERVER value), so the
    // removed row is still in the DOM until the PATCH merge re-renders it out.
    // Under real network latency the interim double-rAF focus above can land on
    // the row BEING REMOVED, and the merge then destroys it (rows shrink,
    // track $index drops the tail) — taking focus to <body>. Re-apply the focus
    // AFTER the merge, when the trigger at the same index is the row that
    // replaced the removed one (or the fallback last trigger / "+ Add step").
    await save;
    if (this.id() !== id) return; // route changed mid-flight — the new recipe owns focus
    this.focusTouchActionTarget('step', index);
  }

  async onStepMoveUp(index: number): Promise<void> {
    if (!this.isOwner() || this.editingStepIndex() !== null) return;
    if (index <= 0) return;
    if (this.savingPart() === 'steps') return;
    this.closeTouchActions({ restoreFocus: false });
    const id = this.id();
    if (!(await this.closeOtherPartEditor())) return;
    if (this.id() !== id) return;
    this.ensureFreshStepModel();
    if (index >= this.editModel().steps.length) return;
    this.editModel.update((m) => {
      const s = [...m.steps];
      [s[index - 1], s[index]] = [s[index], s[index - 1]];
      return { ...m, steps: s };
    });
    void this.doSave('steps', this.buildPatch('steps')).then(() => {
      if (this.id() !== id || !this.isOwner()) return;
      this.focusTouchActionTarget('step', index);
    });
  }

  async onStepMoveDown(index: number): Promise<void> {
    if (!this.isOwner() || this.editingStepIndex() !== null) return;
    if (this.savingPart() === 'steps') return;
    this.closeTouchActions({ restoreFocus: false });
    const id = this.id();
    if (!(await this.closeOtherPartEditor())) return;
    if (this.id() !== id) return;
    this.ensureFreshStepModel();
    if (index >= this.editModel().steps.length - 1) return;
    this.editModel.update((m) => {
      const s = [...m.steps];
      [s[index], s[index + 1]] = [s[index + 1], s[index]];
      return { ...m, steps: s };
    });
    void this.doSave('steps', this.buildPatch('steps')).then(() => {
      if (this.id() !== id || !this.isOwner()) return;
      this.focusTouchActionTarget('step', index);
    });
  }

  canRemoveIngredient(): boolean {
    return this.currentIngredients().length > 1;
  }
  dismissBackendError(): void {
    this.backendError.set(null);
    this.backendErrorPart.set(null);
  }

  private scheduleSave(part: EditPart, canSave?: () => boolean): void {
    if (this.isDeleting() || (part === 'ingredients' && !this.isOwner())) return;
    if (this.pendingSave) clearTimeout(this.pendingSave.timer);
    this.saveStatus.set('saving');
    this.pendingSave = {
      part,
      timer: setTimeout(() => {
        this.pendingSave = null;
        if (canSave && !canSave()) {
          this.saveStatus.set('idle');
          return;
        }
        if (this.isDeleting()) return;
        // Build the patch at FIRE time: the model has the latest keystroke by then.
        // Building it in the (input) handler can capture a stale value, because the
        // [formField] host listener runs after the template's (input) listener.
        void this.doSave(part, this.buildPatch(part));
      }, AUTO_SAVE_MS),
    };
  }

  /** Only the edited part's fields — the backend accepts single-field PatchRecipe bodies. */
  private buildPatch(part: EditPart): PatchRecipe {
    const m = this.editModel();
    switch (part) {
      case 'title':
        return { title: m.title.trim() || 'Untitled Recipe' };
      case 'portion':
        return { portion_number: Number.isFinite(m.portion_number) ? m.portion_number : 1 };
      case 'ingredients':
        return {
          ingredients: m.ingredients.map((i) => ({ ...i, name: i.name.trim() })),
        };
      case 'steps':
        return { steps: m.steps.map((s) => s.trim()).filter((s) => s.length > 0) };
    }
  }

  private isPartDirty(part: EditPart, patch: PatchRecipe): boolean {
    const current = this.recipeResource.value();
    if (!current) return true;
    switch (part) {
      case 'title':
        return patch.title !== current.title;
      case 'portion':
        return patch.portion_number !== current.portion_number;
      case 'ingredients':
        return JSON.stringify(patch.ingredients) !== JSON.stringify(current.ingredients ?? []);
      case 'steps':
        return JSON.stringify(patch.steps) !== JSON.stringify(current.steps);
    }
  }

  private saveQueue: Promise<void> = Promise.resolve();

  private doSave(
    part: EditPart,
    patch: PatchRecipe,
    opts: { closeOnSuccess?: boolean; allowDuringDelete?: boolean } = {},
  ): Promise<void> {
    if (this.isDeleting() && !opts.allowDuringDelete) return Promise.resolve();
    // Capture the target id NOW: the chain runs later, and the lazy route reuses
    // this instance across /recipes/:id navigations, so reading this.id() at
    // execution time could target a different recipe with the old draft.
    const id = this.id();
    if (part === 'ingredients' || part === 'steps') {
      this.closeTouchActions({ restoreFocus: false });
    }
    // Save-generation counter: a second same-part save queued behind an
    // in-flight one must not have its savingPart cleared by the first chain's
    // .finally — the disabled-window and indicator conditions would under-report.
    const gen = ++this.saveGeneration;
    this.savingPart.set(part);
    this.saveStatus.set('saving');
    // Serialize saves: the backend fetches-then-writes the full item, so concurrent
    // per-part PATCHes could interleave into a lost update; serialization also keeps
    // recipeResource.update(...) merge calls in request order.
    const sessionGeneration = this.auth.sessionGeneration();
    const sessionUserId = this.auth.userId();
    const wasAuthenticated = this.auth.isAuthenticated();
    this.saveQueue = this.saveQueue
      .then(() => {
        // Delete flushing intentionally runs while isDeleting() is true. Use the
        // identity-only owner check here so that the final ingredient PATCH is not
        // mistaken for an edit started after deletion began.
        if (
          !wasAuthenticated ||
          sessionGeneration !== this.auth.sessionGeneration() ||
          sessionUserId !== this.auth.userId() ||
          !this.auth.isAuthenticated()
        ) {
          return undefined;
        }
        if (part === 'ingredients' && !this.isRecipeOwner()) return undefined;
        return this.api.updateRecipe(id, patch);
      })
      .then((saved) => {
        if (part === 'ingredients' || part === 'steps') {
          this.closeTouchActions({ restoreFocus: false });
        }
        if (!saved) return;
        if (part === 'ingredients' && !this.isRecipeOwner()) return;
        // Stale-save guard: if the route param changed while this PATCH was in
        // flight, the id-reset effect already cleared the edit state — skip every
        // side effect so recipe 7's response can never overwrite recipe 999's view.
        if (this.id() !== id) return;
        // PATCH 200 is contractually the full Recipe (doc/api-reference.md §PATCH),
        // but a response body that omits fields (observed: steps) must never
        // replace the whole loaded shape. Merge over the current value so every
        // field the template reads (recipe.steps.length, recipe.ingredients.length)
        // stays intact while still honoring the server's patched values.
        this.recipeResource.update((current) => {
          const merged = { ...current, ...saved };
          if (part === 'ingredients') {
            merged.ingredients =
              saved.ingredients !== undefined
                ? saved.ingredients
                : (patch.ingredients?.map((ingredient) => ({
                    ...ingredient,
                    unit: ingredient.unit as Unit,
                  })) ??
                  current?.ingredients ??
                  []);
          }
          // Keep an optimistic structural update visible even when the API
          // returns a partial recipe without the patched steps array.
          if (part === 'steps' && !saved.steps) {
            merged.steps = patch.steps ?? current?.steps ?? [];
          }
          // Scalar PATCH responses may omit the changed field (or echo the
          // pre-update value). The successful request is the source of truth
          // for the local view until the next GET.
          if (part === 'title' && patch.title !== undefined) {
            merged.title = patch.title;
          }
          if (part === 'portion' && patch.portion_number !== undefined) {
            merged.portion_number = patch.portion_number;
          }
          return merged;
        });
        // Latest save outcome wins: a success after a failed structural save
        // clears the stale banner.
        this.backendError.set(null);
        this.backendErrorPart.set(null);
        this.saveStatus.set('saved');
        if (this.savedTimeout) clearTimeout(this.savedTimeout);
        this.savedTimeout = setTimeout(() => {
          if (this.saveStatus() === 'saved') this.saveStatus.set('idle');
        }, 3000);
        if (opts.closeOnSuccess) this.closePartEditor(part);
      })
      .catch((err) => {
        if (part === 'ingredients' || part === 'steps') {
          this.closeTouchActions({ restoreFocus: false });
        }
        if (this.id() !== id) return; // stale failure — do not banner/navigate the new recipe
        if (part === 'ingredients' && !this.isOwner()) {
          this.clearIngredientEditorAfterOwnershipLoss();
          return;
        }
        if (err instanceof ApiErrorResponse && err.status === 404) {
          // doc/api-reference.md PATCH /recipes/{id} — deleted by another client/session,
          // or an ownership change (cross-user PATCH now returns 404, never 403):
          // "Display a 'This recipe no longer exists' message and navigate away — do not retry."
          // Keep the editor mounted so the banner renders before navigation unmounts.
          this.backendError.set('This recipe no longer exists');
          this.backendErrorPart.set(part);
          this.saveStatus.set('error');
          void this.router.navigate(['/recipes']);
        } else if (err instanceof ApiErrorResponse && err.status === 400) {
          this.saveStatus.set('error');
          this.backendError.set(err.body.error);
          this.backendErrorPart.set(part);
        } else {
          // Includes 401 (HttpRecipeApi refreshes and retries once; a 401 that
          // survives refresh lands here with the draft preserved).
          this.saveStatus.set('error');
          this.backendErrorPart.set(part);
        }
      })
      .finally(() => {
        if (gen === this.saveGeneration) this.savingPart.set(null);
      });
    return this.saveQueue;
  }

  private emptyRecipe(): Recipe {
    return {
      id: '',
      userId: '',
      title: '',
      portion_number: 1,
      ingredients: [],
      steps: [],
      status: 'ACTIVE',
    };
  }
}
