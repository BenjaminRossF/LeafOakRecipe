import type { Book } from './book';

/** Unit enum matching backend validation. */
export type Unit = 'g' | 'kg' | 'mg' | 'cup' | 'tsp' | 'tbsp' | 'u' | 'l' | 'ml';

export interface Ingredient {
  name: string;
  quantity: number;
  unit: Unit;
}

/** Backend-aligned Recipe. id is a UUID v4 string. */
export type RecipeStatus = 'ACTIVE' | 'PENDING_DELETE';

export interface Recipe {
  id: string;
  userId: string;
  title: string;
  portion_number: number;
  ingredients: Ingredient[];
  steps: string[];
  status: RecipeStatus;
  undoUntil?: number;
  ttl?: number;
}

export interface RecipeDetail extends Recipe {
  books: Book[];
}
