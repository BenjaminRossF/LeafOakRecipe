import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { RECIPE_API } from './core/api/recipe-api';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'recipes' },
  { path: 'recipes', loadComponent: () => import('./features/recipes/recipe-list/recipe-list') },
  {
    path: 'recipes/new',
    loadComponent: () => import('./features/recipes/recipe-new/recipe-new'),
    canActivate: [
      () => {
        const api = inject(RECIPE_API);
        const router = inject(Router);
        return api
          .createRecipe()
          .then((recipe) => {
            router.navigate(['/recipes', recipe.id], { state: { isNew: true } });
            return false;
          })
          .catch(() => {
            sessionStorage.setItem('createError', "Couldn't create recipe. Please try again.");
            return router.parseUrl('/recipes');
          });
      },
    ],
  },
  {
    path: 'recipes/:id',
    loadComponent: () => import('./features/recipes/recipe-detail/recipe-detail'),
  },
  { path: 'signup', loadComponent: () => import('./features/auth/signup/signup') },
  { path: '**', redirectTo: 'recipes' },
];
