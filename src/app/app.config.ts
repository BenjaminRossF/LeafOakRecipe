import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';

import { routes } from './app.routes';
import { RECIPE_API } from './core/api/recipe-api';
import { USER_API } from './core/api/user-api';
import { HttpRecipeApi } from './core/api/http-recipe-api';
import { HttpUserApi } from './core/api/http-user-api';
import { authInterceptor } from './core/auth/auth.interceptor';
import { devUserInterceptor } from './core/auth/dev-user.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withInterceptors([authInterceptor, devUserInterceptor])),
    { provide: RECIPE_API, useClass: HttpRecipeApi },
    { provide: USER_API, useClass: HttpUserApi },
  ],
};
