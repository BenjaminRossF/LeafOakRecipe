import { Recipe } from '@app/core/models/recipe';

export const MOCK_RECIPES: readonly Recipe[] = [
  {
    id: 1,
    name: 'Herb Garden Frittata',
    description: 'Eggs, soft herbs, and a warm skillet breakfast for slow mornings.',
    price: 8.5,
    ingredients: [
      { name: 'Eggs', quantity: 6 },
      { name: 'Fresh herbs (mixed)', quantity: 1 },
      { name: 'Milk', quantity: 0.25 },
      { name: 'Butter', quantity: 1 },
    ],
  },
  {
    id: 2,
    name: 'Roasted Root Medley',
    description: 'Carrots, parsnips, and beets with olive oil and thyme.',
    price: 11.0,
    ingredients: [
      { name: 'Carrots', quantity: 4 },
      { name: 'Parsnips', quantity: 3 },
      { name: 'Beets', quantity: 2 },
      { name: 'Olive oil (tbsp)', quantity: 3 },
      { name: 'Thyme sprigs', quantity: 4 },
    ],
  },
  {
    id: 3,
    name: 'Lemon Myrtle Pasta',
    description: 'Bright citrus pasta with garlic, olive oil, and cracked pepper.',
    price: 14.25,
    ingredients: [
      { name: 'Spaghetti (g)', quantity: 400 },
      { name: 'Lemons', quantity: 2 },
      { name: 'Garlic cloves', quantity: 3 },
      { name: 'Olive oil (tbsp)', quantity: 4 },
      { name: 'Parmesan (g)', quantity: 80 },
    ],
  },
  {
    id: 4,
    name: 'Oak-Smoked Bean Stew',
    description: 'Slow beans, smoked paprika, and crusty bread weather.',
    price: 12.0,
    ingredients: [
      { name: 'Dried beans (cups)', quantity: 2 },
      { name: 'Onion', quantity: 1 },
      { name: 'Smoked paprika (tsp)', quantity: 2 },
      { name: 'Vegetable stock (cups)', quantity: 4 },
    ],
  },
  {
    id: 5,
    name: 'Honey Oat Loaf',
    description: 'A tender everyday loaf with honey and rolled oats.',
    price: 6.75,
    ingredients: [
      { name: 'Bread flour (g)', quantity: 400 },
      { name: 'Rolled oats (g)', quantity: 80 },
      { name: 'Honey (tbsp)', quantity: 3 },
      { name: 'Yeast (tsp)', quantity: 2 },
    ],
  },
  {
    id: 6,
    name: 'Crisp Apple Slaw',
    description: 'Shredded apple, cabbage, and a sharp cider dressing.',
    price: 7.5,
    ingredients: [
      { name: 'Green apples', quantity: 2 },
      { name: 'Cabbage (cups shredded)', quantity: 3 },
      { name: 'Cider vinegar (tbsp)', quantity: 2 },
      { name: 'Dijon mustard (tsp)', quantity: 1 },
    ],
  },
  {
    id: 7,
    name: 'Forest Mushroom Toast',
    description: 'Sautéed mushrooms on thick toast with crème fraîche.',
    price: 10.0,
    ingredients: [
      { name: 'Mixed mushrooms (g)', quantity: 300 },
      { name: 'Sourdough slices', quantity: 4 },
      { name: 'Crème fraîche (tbsp)', quantity: 4 },
      { name: 'Garlic cloves', quantity: 2 },
    ],
  },
  {
    id: 8,
    name: 'Evening Lentil Soup',
    description: 'Comfort lentils with carrot, celery, and bay.',
    price: 9.25,
    ingredients: [
      { name: 'Brown lentils (cups)', quantity: 1.5 },
      { name: 'Carrot', quantity: 2 },
      { name: 'Celery stalks', quantity: 2 },
      { name: 'Bay leaves', quantity: 2 },
    ],
  },
] as const;
