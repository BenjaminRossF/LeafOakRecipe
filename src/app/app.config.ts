// app.config.ts
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideAuth, LogLevel, type OpenIdConfiguration } from 'angular-auth-oidc-client';

import { routes } from './app.routes';
import { RECIPE_API } from './core/api/recipe-api';
import { USER_API } from './core/api/user-api';
import { HttpRecipeApi } from './core/api/http-recipe-api';
import { HttpUserApi } from './core/api/http-user-api';
import { BOOK_API } from './core/api/book-api';
import { HttpBookApi } from './core/api/http-book-api';
import { authInterceptor } from './core/auth/auth.interceptor';
import { environment } from '@environments/environment';

// Cognito's managed-login /logout endpoint requires client_id + logout_uri.
// Values must NOT be pre-encoded — the library URL-encodes them via HttpParams.
export const authConfig: OpenIdConfiguration = {
  authority: `https://cognito-idp.${environment.cognito.region}.amazonaws.com/${
    environment.cognito.userPoolId
  }`,
  redirectUrl: environment.cognito.redirectSignIn[0],
  postLogoutRedirectUri: environment.cognito.redirectSignOut[0],
  clientId: environment.cognito.clientId,
  scope: 'openid email profile',
  responseType: 'code',
  silentRenew: true,
  useRefreshToken: true,
  logLevel: LogLevel.None,
  customParamsEndSessionRequest: {
    client_id: environment.cognito.clientId,
    logout_uri: environment.cognito.redirectSignOut[0],
  },
};

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withInterceptors([authInterceptor])),
    provideAuth({ config: authConfig }),
    { provide: RECIPE_API, useClass: HttpRecipeApi },
    { provide: USER_API, useClass: HttpUserApi },
    { provide: BOOK_API, useClass: HttpBookApi },
  ],
};
