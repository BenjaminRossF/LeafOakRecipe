import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideLoaderCircle, LucideTrash2 } from '@lucide/angular';
import { Recipe } from '@app/core/models/recipe';

@Component({
  selector: 'app-recipe-card',
  imports: [RouterLink, LucideLoaderCircle, LucideTrash2],
  templateUrl: './recipe-card.html',
})
export class RecipeCard {
  readonly recipe = input.required<Recipe>();
  readonly restored = input(false);
  readonly canDelete = input(false);
  readonly deletePending = input(false);
  readonly deleteClicked = output<void>();
}
