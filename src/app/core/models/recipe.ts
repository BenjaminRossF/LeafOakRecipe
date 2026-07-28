/** Unit enum matching backend validation: g | kg | mg | cup | spoon | l | ml */
export type Unit = 'g' | 'kg' | 'mg' | 'cup' | 'spoon' | 'l' | 'ml';

export interface Ingredient {
  name: string;
  quantity: number;
  unit: Unit;
}

/** Backend-aligned Recipe. id is a UUID v4 string. */
export interface Recipe {
  id: string;
  userId: string;
  title: string;
  portion_number: number;
  ingredients: Ingredient[];
  steps: string[];
}
