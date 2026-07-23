export interface Ingredient {
  name: string;
  quantity: number;
}

/** Domain recipe. `id` is numeric for mock MVP; HTTP may later use string ids. */
export interface Recipe {
  id: number;
  name: string;
  description: string;
  price: number;
  ingredients: Ingredient[];
}
