import { DestroyRef, Component, computed, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { AuthService } from '@app/core/auth/auth.service';
import { RecipeCard } from '@shared/ui/recipe-card/recipe-card';
import { Recipe } from '@app/core/models/recipe';
import {
  LucideLoaderCircle,
  LucideLogIn,
  LucidePlus,
  LucideRotateCcw,
  LucideX,
} from '@lucide/angular';

const PAGE_SIZE = 20;

@Component({
  selector: 'app-recipe-list',
  imports: [
    RouterLink,
    RecipeCard,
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
  readonly auth = inject(AuthService);
  private readonly title = inject(Title);
  private readonly destroyRef = inject(DestroyRef);
  private destroyed = false;
  private loadStarted = false;
  private authGeneration = 0;

  readonly search = signal('');
  readonly allRecipes = signal<Recipe[]>([]);
  readonly cursor = signal<string | undefined>(undefined);
  readonly isLoadingMore = signal(false);
  readonly pageError = signal<string | null>(null);
  readonly createError = signal<string | null>(null);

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
    });
    effect(() => {
      if (!this.auth.isAuthenticated()) {
        this.authGeneration++;
        this.allRecipes.set([]);
        this.cursor.set(undefined);
        this.search.set('');
        this.pageError.set(null);
        this.isLoadingMore.set(false);
      }
    });
    void this.initialize();
  }

  private async initialize(): Promise<void> {
    await this.auth.waitForReady();
    if (this.destroyed || this.loadStarted || !this.auth.isAuthenticated()) return;
    this.loadStarted = true;
    await this.loadPage();
  }

  private async loadPage(): Promise<void> {
    if (this.destroyed || this.isLoadingMore() || !this.auth.isAuthenticated()) return;
    const generation = this.authGeneration;
    this.isLoadingMore.set(true);
    this.pageError.set(null);
    try {
      const page = await this.api.getRecipes(PAGE_SIZE, this.cursor());
      if (this.destroyed || !this.auth.isAuthenticated() || generation !== this.authGeneration)
        return;
      this.allRecipes.update((curr) => [...curr, ...page.recipes]);
      this.cursor.set(page.cursor);
    } catch {
      if (!this.destroyed && this.auth.isAuthenticated() && generation === this.authGeneration) {
        this.pageError.set("Couldn't load more recipes.");
      }
    } finally {
      if (!this.destroyed) this.isLoadingMore.set(false);
    }
  }

  loadMore(): void {
    if (this.hasMore() && !this.isLoadingMore() && this.auth.isAuthenticated())
      void this.loadPage();
  }

  retry(): void {
    if (!this.isLoadingMore() && this.auth.isAuthenticated()) void this.loadPage();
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
}
