import { DestroyRef, Component, computed, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { RecipeCard } from '@shared/ui/recipe-card/recipe-card';
import { Recipe } from '@app/core/models/recipe';

const PAGE_SIZE = 20;

@Component({
  selector: 'app-recipe-list',
  imports: [RecipeCard],
  templateUrl: './recipe-list.html',
})
export default class RecipeList {
  private readonly api = inject(RECIPE_API);
  private readonly title = inject(Title);
  private readonly destroyRef = inject(DestroyRef);
  private destroyed = false;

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
    this.loadPage();
  }

  private async loadPage(): Promise<void> {
    if (this.destroyed) return;
    this.isLoadingMore.set(true);
    this.pageError.set(null);
    try {
      const page = await this.api.getRecipes(PAGE_SIZE, this.cursor());
      this.allRecipes.update((curr) => [...curr, ...page.recipes]);
      this.cursor.set(page.cursor);
    } catch {
      this.pageError.set("Couldn't load more recipes.");
    } finally {
      if (!this.destroyed) this.isLoadingMore.set(false);
    }
  }

  loadMore(): void {
    if (this.hasMore() && !this.isLoadingMore()) this.loadPage();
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
