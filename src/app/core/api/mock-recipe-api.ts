import { Service } from '@angular/core';
import { Recipe } from '@app/core/models/recipe';
import { RecipeApi } from './recipe-api';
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
}
