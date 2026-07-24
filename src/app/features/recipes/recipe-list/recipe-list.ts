import { Component, computed, inject, resource, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { RecipeCard } from '@shared/ui/recipe-card/recipe-card';

@Component({
  selector: 'app-recipe-list',
  imports: [RecipeCard, RouterLink],
  templateUrl: './recipe-list.html',
})
export default class RecipeList {
  private readonly api = inject(RECIPE_API);
  private readonly title = inject(Title);

  readonly search = signal('');

  readonly recipesResource = resource({
    loader: ({ abortSignal }) => this.api.getAll(abortSignal),
  });

  readonly filteredRecipes = computed(() => {
    const list = this.recipesResource.value() ?? [];
    const q = this.search().trim().toLowerCase();
    if (!q) return list;
    return list.filter((r) => r.name.toLowerCase().includes(q));
  });

  readonly resultCountLabel = computed(() => {
    const q = this.search().trim();
    const n = this.filteredRecipes().length;
    if (q) return `${n} matching “${q}”`;
    return n === 1 ? '1 recipe' : `${n} recipes`;
  });

  constructor() {
    this.title.setTitle('Recipes · LeafOak');
  }

  onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.search.set(value);
  }

  clearSearch(): void {
    this.search.set('');
  }
}
