import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';

import { routes } from './app.routes';
import { RECIPE_API } from './core/api/recipe-api';
import { MockRecipeApi } from './core/api/mock-recipe-api';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    { provide: RECIPE_API, useClass: MockRecipeApi },
  ],
};
