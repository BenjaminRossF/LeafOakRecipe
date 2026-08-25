import {
  DestroyRef,
  Component,
  computed,
  effect,
  inject,
  signal,
  viewChild,
  ElementRef,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { BOOK_API, BookApi } from '@app/core/api/book-api';
import { AuthService } from '@app/core/auth/auth.service';
import { BookCatalogService } from '@app/core/books/book-catalog.service';
import { Book } from '@app/core/models/book';
import { RecipeDeletionCoordinator } from '@app/core/recipes/recipe-deletion-coordinator';
import { RecipeCard } from '@shared/ui/recipe-card/recipe-card';
import { Recipe } from '@app/core/models/recipe';
import {
  LucideLoaderCircle,
  LucideLogIn,
  LucidePlus,
  LucideRotateCcw,
  LucideX,
} from '@lucide/angular';
import { ApiErrorResponse } from '@app/core/api/api-error';
import { RecipeListBookManagement } from './recipe-list-book-management';
import { BookFilterChip } from '@shared/ui/book-filter-chip/book-filter-chip';

const PAGE_SIZE = 20;

@Component({
  selector: 'app-recipe-list',
  host: { 'data-test': 'recipe-list' },
  imports: [
    RouterLink,
    RecipeCard,
    RecipeListBookManagement,
    BookFilterChip,
    LucideLoaderCircle,
    LucideLogIn,
    LucidePlus,
    LucideRotateCcw,
    LucideX,
  ],
  templateUrl: './recipe-list.html',
})
export default class RecipeList {
  private readonly api = inject(RECIPE_API);
  private readonly bookApi = inject<BookApi>(BOOK_API);
  readonly bookCatalog = inject(BookCatalogService);
  readonly auth = inject(AuthService);
  private readonly title = inject(Title);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly deletionCoordinator = inject(RecipeDeletionCoordinator);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('recipesHeading');
  private requestController: AbortController | undefined;
  private bookResolutionController: AbortController | undefined;
  private initialQueryTransition!: Promise<void>;
  private resolveInitialQueryTransition!: () => void;
  private initialQueryTransitionActive = true;
  private initialQueryTransitionSettled = false;
  private queryTransitionPending = false;
  private queryTransitionGeneration = 0;
  private focusAfterTransition: string | null | undefined;
  private destroyed = false;
  private loadStarted = false;
  private authGeneration = 0;
  private listGeneration = 0;
  private readonly tombstones = new Set<string>();
  readonly pendingDeleteIds = signal<ReadonlySet<string>>(new Set());

  readonly search = signal('');
  readonly bookId = signal<string | null>(null);
  readonly selectedBook = signal<Book | null>(null);
  readonly bookFilterState = signal<'none' | 'resolving' | 'active' | 'pending' | 'unavailable'>(
    'none',
  );
  readonly allRecipes = signal<Recipe[]>([]);
  readonly cursor = signal<string | undefined>(undefined);
  readonly isLoadingMore = signal(false);
  readonly pageError = signal<string | null>(null);
  readonly createError = signal<string | null>(null);
  readonly restoredRecipeId = signal<string | null>(null);
  readonly restorationAnnouncement = signal('');
  readonly deleteError = signal<string | null>(null);

  readonly hasMore = computed(() => this.cursor() !== undefined);

  readonly filteredRecipes = computed(() => {
    const list = this.allRecipes();
    const q = this.search().trim().toLowerCase();
    if (!q) return list;
    return list.filter((r) => r.title.toLowerCase().includes(q));
  });

  readonly resultCountLabel = computed(() => {
    const q = this.search().trim();
    const n = this.filteredRecipes().length;
    if (q) return `${n} matching "${q}"`;
    return n === 1 ? '1 recipe' : `${n} recipes`;
  });

  constructor() {
    this.title.setTitle('Recipes · LeafOak');

    const err = sessionStorage.getItem('createError');
    if (err) {
      this.createError.set(err);
      sessionStorage.removeItem('createError');
    }

    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.requestController?.abort();
      this.bookResolutionController?.abort();
    });
    this.initialQueryTransition = new Promise(
      (resolve) => (this.resolveInitialQueryTransition = resolve),
    );
    let initial = true;
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('bookId');
      const isInitialTransition = this.initialQueryTransitionActive;
      if (initial) {
        initial = false;
        void this.transitionToBook(id, isInitialTransition);
      } else if (id !== this.bookId()) {
        void this.transitionToBook(id, isInitialTransition);
      }
    });
    const removeRestorationListener = this.deletionCoordinator.onRestoration((restored) =>
      this.reconcileRestoration(restored),
    );
    this.destroyRef.onDestroy(removeRestorationListener);
    effect(() => {
      if (!this.auth.isAuthenticated()) {
        this.authGeneration++;
        this.allRecipes.set([]);
        this.cursor.set(undefined);
        this.search.set('');
        this.pageError.set(null);
        this.isLoadingMore.set(false);
        this.tombstones.clear();
        this.pendingDeleteIds.set(new Set());
        this.deleteError.set(null);
        this.requestController?.abort();
        this.bookResolutionController?.abort();
      }
    });
    void this.initialize();
  }

  private async initialize(): Promise<void> {
    await this.auth.waitForReady();
    await this.initialQueryTransition;
    if (this.destroyed || this.loadStarted || !this.auth.isAuthenticated()) return;
    this.loadStarted = true;
    await this.loadPage();
    const restored = this.deletionCoordinator.restoredResource();
    if (restored) this.reconcileRestoration(restored);
  }

  private async loadPage(): Promise<void> {
    if (this.destroyed || this.isLoadingMore() || !this.auth.isAuthenticated()) return;
    if (this.bookId() && this.bookFilterState() === 'unavailable') return;
    const generation = this.authGeneration;
    const listGeneration = ++this.listGeneration;
    const controller = new AbortController();
    this.requestController = controller;
    this.isLoadingMore.set(true);
    this.pageError.set(null);
    try {
      const page = this.bookId()
        ? await this.bookApi.getBookRecipes(
            this.bookId()!,
            PAGE_SIZE,
            this.cursor(),
            controller.signal,
          )
        : await this.api.getRecipes(PAGE_SIZE, this.cursor(), controller.signal);
      if (
        this.destroyed ||
        !this.auth.isAuthenticated() ||
        generation !== this.authGeneration ||
        listGeneration !== this.listGeneration
      )
        return;
      const incoming = page.recipes.filter(
        (recipe) => recipe.status === 'ACTIVE' && !this.tombstones.has(recipe.id),
      );
      this.allRecipes.update((curr) => {
        const byId = new Map(curr.map((recipe) => [recipe.id, recipe]));
        for (const recipe of incoming) byId.set(recipe.id, recipe);
        return [...byId.values()];
      });
      this.cursor.set(page.cursor);
    } catch {
      if (
        !this.destroyed &&
        this.auth.isAuthenticated() &&
        generation === this.authGeneration &&
        listGeneration === this.listGeneration
      ) {
        this.pageError.set("Couldn't load more recipes.");
      }
    } finally {
      if (
        !this.destroyed &&
        generation === this.authGeneration &&
        listGeneration === this.listGeneration
      )
        this.isLoadingMore.set(false);
      if (this.requestController === controller) this.requestController = undefined;
    }
  }

  loadMore(): void {
    if (this.hasMore() && !this.isLoadingMore() && this.auth.isAuthenticated())
      void this.loadPage();
  }

  refresh(): void {
    if (this.destroyed || !this.auth.isAuthenticated()) return;
    this.listGeneration++;
    this.cursor.set(undefined);
    this.allRecipes.set([]);
    this.pageError.set(null);
    this.isLoadingMore.set(false);
    this.requestController?.abort();
    void this.loadPage();
  }

  retry(): void {
    if (!this.isLoadingMore() && this.auth.isAuthenticated()) void this.loadPage();
  }

  reloadRecipes(): void {
    if (this.queryTransitionPending) return;
    this.refresh();
  }

  dismissCreateError(): void {
    this.createError.set(null);
  }

  onSearchInput(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
  }

  clearSearch(): void {
    this.search.set('');
  }

  clearBookFilter(): void {
    if (!this.bookId()) return;
    this.focusAfterTransition = null;
    this.focusBookChip(null);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { bookId: null },
      queryParamsHandling: 'merge',
    });
  }

  selectBook(id: string, selected: boolean): void {
    this.focusAfterTransition = selected ? id : null;
    this.focusBookChip(selected ? id : null);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { bookId: selected ? id : null },
      queryParamsHandling: 'merge',
    });
  }

  bookChipSelected(id: string): boolean {
    return this.bookId() === id;
  }

  isSelectedBook(book: { id: string }): boolean {
    return book.id === this.bookId();
  }

  selectedBookNotInCatalog(): boolean {
    return !this.bookCatalog.books().some((book) => this.isSelectedBook(book));
  }

  isOwner(recipe: Recipe): boolean {
    return recipe.userId === this.auth.userId();
  }

  isDeleting(id: string): boolean {
    return this.pendingDeleteIds().has(id);
  }

  async deleteRecipe(recipe: Recipe): Promise<void> {
    if (!this.isOwner(recipe) || this.pendingDeleteIds().has(recipe.id) || this.destroyed) return;

    const id = recipe.id;
    const generation = this.authGeneration;
    const visibleIds = this.filteredRecipes().map((item) => item.id);
    const successorId = visibleIds[visibleIds.indexOf(id) + 1];
    this.pendingDeleteIds.update((ids) => new Set(ids).add(id));
    this.tombstones.add(id);
    this.deleteError.set(null);
    try {
      await this.deletionCoordinator.delete({
        kind: 'recipe',
        id,
        title: recipe.title,
        request: () => this.api.deleteRecipe(id),
      });
      if (this.destroyed || !this.auth.isAuthenticated() || generation !== this.authGeneration)
        return;
      this.allRecipes.update((recipes) => recipes.filter((item) => item.id !== id));
      queueMicrotask(() => this.focusAfterRemoval(successorId));
    } catch (error) {
      if (this.destroyed || !this.auth.isAuthenticated() || generation !== this.authGeneration)
        return;
      if (error instanceof ApiErrorResponse && error.status === 404) {
        this.allRecipes.update((recipes) => recipes.filter((item) => item.id !== id));
        queueMicrotask(() => this.focusAfterRemoval(successorId));
      } else if (error instanceof Error && error.name === 'RecipeDeletionCancelledError') {
        this.tombstones.delete(id);
      } else {
        this.tombstones.delete(id);
        this.deleteError.set("Couldn't delete the recipe. Try again.");
      }
    } finally {
      this.pendingDeleteIds.update((ids) => {
        const next = new Set(ids);
        next.delete(id);
        return next;
      });
    }
  }

  private reconcileRestoration(
    restored: ReturnType<RecipeDeletionCoordinator['restoredResource']>,
  ): void {
    if (
      this.destroyed ||
      !this.auth.isAuthenticated() ||
      !restored ||
      restored.kind !== 'recipe' ||
      restored.resource.status !== 'ACTIVE'
    )
      return;
    this.deletionCoordinator.consumeRestoration(restored.operationId);
    const recipe = restored.resource;
    const hiddenByFilter = !recipe.title.toLowerCase().includes(this.search().trim().toLowerCase());
    this.restoredRecipeId.set(hiddenByFilter ? null : restored.id);
    this.restorationAnnouncement.set(
      hiddenByFilter
        ? `${recipe.title} was restored but is hidden by the current search.`
        : `${recipe.title} was restored.`,
    );
    this.tombstones.delete(restored.id);
    if (this.allRecipes().some((recipe) => recipe.id === restored.id)) {
      this.allRecipes.update((recipes) =>
        recipes.map((item) => (item.id === restored.id ? recipe : item)),
      );
    } else {
      void this.reloadAfterRestoration();
    }
    queueMicrotask(() => this.heading()?.nativeElement.focus());
  }

  private async reloadAfterRestoration(): Promise<void> {
    if (this.destroyed || !this.auth.isAuthenticated()) return;
    const generation = this.authGeneration;
    const listGeneration = ++this.listGeneration;
    this.requestController?.abort();
    const controller = new AbortController();
    this.requestController = controller;
    this.isLoadingMore.set(true);
    try {
      const page = this.bookId()
        ? await this.bookApi.getBookRecipes(this.bookId()!, PAGE_SIZE, undefined, controller.signal)
        : await this.api.getRecipes(PAGE_SIZE, undefined, controller.signal);
      if (
        this.destroyed ||
        !this.auth.isAuthenticated() ||
        generation !== this.authGeneration ||
        listGeneration !== this.listGeneration
      )
        return;
      const incoming = page.recipes.filter(
        (recipe) => recipe.status === 'ACTIVE' && !this.tombstones.has(recipe.id),
      );
      const byId = new Map(incoming.map((recipe) => [recipe.id, recipe]));
      this.allRecipes.set([...byId.values()]);
      this.cursor.set(page.cursor);
    } catch {
      // Undo already succeeded; leave the existing list intact if reconciliation cannot reload.
    } finally {
      if (
        !this.destroyed &&
        generation === this.authGeneration &&
        listGeneration === this.listGeneration
      )
        this.isLoadingMore.set(false);
      if (this.requestController === controller) this.requestController = undefined;
    }
  }

  private async transitionToBook(id: string | null, initial: boolean): Promise<void> {
    const transitionGeneration = ++this.queryTransitionGeneration;
    this.queryTransitionPending = true;
    this.requestController?.abort();
    this.bookResolutionController?.abort();
    this.listGeneration++;
    this.bookId.set(id);
    this.selectedBook.set(null);
    this.bookFilterState.set(id ? 'resolving' : 'none');
    this.allRecipes.set([]);
    this.cursor.set(undefined);
    this.pageError.set(null);
    this.isLoadingMore.set(false);

    if (!id) {
      this.queryTransitionPending = false;
      if (initial && transitionGeneration === this.queryTransitionGeneration)
        this.completeInitialQueryTransition();
      else if (this.auth.isAuthenticated()) void this.loadPage();
      this.scheduleQueryFocus();
      return;
    }

    await this.auth.waitForReady();
    if (
      this.destroyed ||
      !this.auth.isAuthenticated() ||
      this.bookId() !== id ||
      transitionGeneration !== this.queryTransitionGeneration
    ) {
      if (transitionGeneration === this.queryTransitionGeneration)
        this.queryTransitionPending = false;
      if (initial && transitionGeneration === this.queryTransitionGeneration)
        this.completeInitialQueryTransition();
      return;
    }
    const controller = new AbortController();
    this.bookResolutionController = controller;
    try {
      const book =
        this.bookCatalog.getCachedBookById(id) ??
        (await this.bookApi.getBookById(id, controller.signal));
      if (
        this.destroyed ||
        this.bookId() !== id ||
        transitionGeneration !== this.queryTransitionGeneration
      )
        return;
      if (!book || (book.status === 'PENDING_DELETE' && (book.undoUntil ?? 0) <= Date.now())) {
        this.bookFilterState.set('unavailable');
      } else {
        this.selectedBook.set(book);
        this.bookFilterState.set(book.status === 'PENDING_DELETE' ? 'pending' : 'active');
      }
    } catch {
      if (this.bookId() === id && transitionGeneration === this.queryTransitionGeneration)
        this.bookFilterState.set('unavailable');
    } finally {
      if (this.bookId() === id && transitionGeneration === this.queryTransitionGeneration) {
        this.queryTransitionPending = false;
        if (initial) this.completeInitialQueryTransition();
        else if (this.bookFilterState() !== 'unavailable') void this.loadPage();
        this.scheduleQueryFocus();
      }
      if (this.bookResolutionController === controller) this.bookResolutionController = undefined;
    }
  }

  private completeInitialQueryTransition(): void {
    if (this.initialQueryTransitionSettled) return;
    this.initialQueryTransitionSettled = true;
    this.initialQueryTransitionActive = false;
    this.resolveInitialQueryTransition();
  }

  private scheduleQueryFocus(): void {
    if (this.focusAfterTransition === undefined) return;
    const focusTarget = this.focusAfterTransition;
    this.focusAfterTransition = undefined;
    queueMicrotask(() => queueMicrotask(() => this.focusBookChip(focusTarget)));
  }

  private focusBookChip(id: string | null, attempt = 0): void {
    const root = this.heading()?.nativeElement.closest('app-root') ?? document;
    const target = id
      ? root.querySelector<HTMLElement>(`button[data-test="book-chip-${id}"]`)
      : root.querySelector<HTMLElement>('#recipe-search');
    if (!target) {
      if (attempt < 5) setTimeout(() => this.focusBookChip(id, attempt + 1));
      return;
    }
    target.focus();
    setTimeout(() => {
      if (document.activeElement !== target && target.isConnected) target.focus();
    });
  }

  private focusAfterRemoval(successorId?: string): void {
    const root = this.heading()?.nativeElement.closest('app-root') ?? document;
    const next = successorId
      ? root.querySelector<HTMLElement>(`app-recipe-card a[href$="/recipes/${successorId}"]`)
      : null;
    (
      next ??
      this.heading()?.nativeElement ??
      root.querySelector<HTMLElement>('#recipe-search')
    )?.focus();
  }
}
