import { CurrencyPipe } from '@angular/common';
import { Component, effect, inject, input, numberAttribute, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { RECIPE_API } from '@app/core/api/recipe-api';

@Component({
  selector: 'app-recipe-detail',
  imports: [RouterLink, CurrencyPipe],
  templateUrl: './recipe-detail.html',
})
export default class RecipeDetail {
  private readonly api = inject(RECIPE_API);
  private readonly title = inject(Title);

  readonly id = input.required<number, string>({ transform: numberAttribute });

  readonly recipeResource = resource({
    params: () => this.id(),
    loader: ({ params, abortSignal }) => {
      if (!Number.isFinite(params) || params <= 0) {
        return Promise.resolve(undefined);
      }
      return this.api.getById(params, abortSignal);
    },
  });

  constructor() {
    effect(() => {
      const recipe = this.recipeResource.value();
      if (this.recipeResource.isLoading()) {
        this.title.setTitle('Loading · LeafOak');
        return;
      }
      if (recipe) {
        this.title.setTitle(`${recipe.name} · LeafOak`);
      } else {
        this.title.setTitle('Recipe not found · LeafOak');
      }
    });
  }
}
