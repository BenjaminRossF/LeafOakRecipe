import { InjectionToken } from '@angular/core';
import { Recipe } from '@app/core/models/recipe';

/**
 * Backend port for recipes. Swap MockRecipeApi -> HttpRecipeApi in app.config
 * when the real API is ready; feature components stay unchanged.
 */
export interface RecipeApi {
  getAll(abortSignal?: AbortSignal): Promise<Recipe[]>;
  getById(id: number, abortSignal?: AbortSignal): Promise<Recipe | undefined>;
}

export const RECIPE_API = new InjectionToken<RecipeApi>('RECIPE_API');
