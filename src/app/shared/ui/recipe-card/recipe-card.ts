import { CurrencyPipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Recipe } from '@app/core/models/recipe';

@Component({
  selector: 'app-recipe-card',
  imports: [RouterLink, CurrencyPipe],
  templateUrl: './recipe-card.html',
})
export class RecipeCard {
  readonly recipe = input.required<Recipe>();
}
