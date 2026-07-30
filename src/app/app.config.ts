// app.config.ts
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideAuth, LogLevel } from 'angular-auth-oidc-client';

import { routes } from './app.routes';
import { RECIPE_API } from './core/api/recipe-api';
import { USER_API } from './core/api/user-api';
import { HttpRecipeApi } from './core/api/http-recipe-api';
import { HttpUserApi } from './core/api/http-user-api';
import { authInterceptor } from './core/auth/auth.interceptor';
import { devUserInterceptor } from './core/auth/dev-user.interceptor';
import { environment } from '@environments/environment';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withInterceptors([authInterceptor, devUserInterceptor])),
    provideAuth({
      config: {
        authority: `https://cognito-idp.${environment.cognito.region}.amazonaws.com/${environment.cognito.userPoolId}`,
        redirectUrl: environment.cognito.redirectSignIn[0],
        postLogoutRedirectUri: environment.cognito.redirectSignOut[0],
        clientId: environment.cognito.clientId,
        scope: 'openid email profile',
        responseType: 'code',
        silentRenew: true,
        useRefreshToken: true,
        logLevel: environment.production ? LogLevel.None : LogLevel.Debug,
      },
    }),

    { provide: RECIPE_API, useClass: HttpRecipeApi },
    { provide: USER_API, useClass: HttpUserApi },
  ],
};
