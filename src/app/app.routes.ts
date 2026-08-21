import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { RECIPE_API, RecipeApi } from './core/api/recipe-api';
import { AuthService } from './core/auth/auth.service';

export const requireAuthenticated = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.waitForReady();
  return auth.isAuthenticated() ? true : router.parseUrl('/recipes');
};

export const createRecipeAndRedirect = () => {
  return createRecipeAndRedirectWith(inject(RECIPE_API), inject(Router));
};

function createRecipeAndRedirectWith(api: RecipeApi, router: Router) {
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
}

export const authenticatedCreateRecipeAndRedirect = async () => {
  const api = inject(RECIPE_API);
  const router = inject(Router);
  const access = await requireAuthenticated();
  return access === true ? createRecipeAndRedirectWith(api, router) : access;
};

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'recipes' },
  {
    path: 'recipes/new',
    loadComponent: () => import('./features/recipes/recipe-new/recipe-new'),
    canActivate: [authenticatedCreateRecipeAndRedirect],
  },
  { path: 'recipes', loadComponent: () => import('./features/recipes/recipe-list/recipe-list') },
  {
    path: 'recipes/:id',
    loadComponent: () => import('./features/recipes/recipe-detail/recipe-detail'),
  },
  { path: 'signup', loadComponent: () => import('./features/auth/signup/signup') },
  { path: '**', redirectTo: 'recipes' },
];
