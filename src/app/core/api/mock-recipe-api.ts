import { Service } from '@angular/core';
import { Recipe } from '@app/core/models/recipe';
import { NewRecipe, RecipeApi } from './recipe-api';
import { MOCK_RECIPES } from './mock-recipes';

const MOCK_DELAY_MS = 300;

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => resolve(), ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function nextMockId(): number {
  // Pick something safely above the highest seeded id so dev sessions don't collide.
  const max = MOCK_RECIPES.reduce((acc, r) => Math.max(acc, r.id), 0);
  return max + Math.floor(Math.random() * 1000) + 1;
}

/** Not root-auto-provided -- wired only via RECIPE_API token in app.config. */
@Service({ autoProvided: false })
export class MockRecipeApi implements RecipeApi {
  async getAll(abortSignal?: AbortSignal): Promise<Recipe[]> {
    await delay(MOCK_DELAY_MS, abortSignal);
    return MOCK_RECIPES.map((r) => structuredClone(r));
  }

  async getById(id: number, abortSignal?: AbortSignal): Promise<Recipe | undefined> {
    await delay(MOCK_DELAY_MS, abortSignal);
    const found = MOCK_RECIPES.find((r) => r.id === id);
    return found ? structuredClone(found) : undefined;
  }

  async create(draft: NewRecipe, abortSignal?: AbortSignal): Promise<Recipe> {
    // Real backend not ready -- log the payload so the rest of the flow can be exercised.
    console.log('[MockRecipeApi.create] payload:', draft);
    await delay(MOCK_DELAY_MS, abortSignal);
    return {
      id: nextMockId(),
      name: draft.name,
      description: draft.description,
      price: draft.price,
      ingredients: draft.ingredients.map((i) => ({ ...i })),
    };
  }
}
