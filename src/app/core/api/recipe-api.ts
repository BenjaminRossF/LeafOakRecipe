import { InjectionToken } from '@angular/core';
import { Ingredient, Recipe, RecipeDetail } from '@app/core/models/recipe';

export interface PaginatedRecipes {
  recipes: Recipe[];
  cursor?: string;
}

export interface PatchRecipe {
  title?: string;
  portion_number?: number;
  ingredients?: Ingredient[];
  steps?: string[];
}

export interface RecipeApi {
  getRecipes(limit?: number, cursor?: string, abortSignal?: AbortSignal): Promise<PaginatedRecipes>;
  getRecipeById(id: string, abortSignal?: AbortSignal): Promise<RecipeDetail | undefined>;
  createRecipe(abortSignal?: AbortSignal): Promise<Recipe>;
  updateRecipe(id: string, patch: PatchRecipe, abortSignal?: AbortSignal): Promise<Recipe>;
  deleteRecipe(id: string, abortSignal?: AbortSignal): Promise<Recipe>;
  undoDeleteRecipe(id: string, abortSignal?: AbortSignal): Promise<Recipe>;
}

export const RECIPE_API = new InjectionToken<RecipeApi>('RECIPE_API');
