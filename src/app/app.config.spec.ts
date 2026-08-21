import { authConfig } from './app.config';
import { environment } from '@environments/environment';
import { LogLevel } from 'angular-auth-oidc-client';

describe('authConfig', () => {
  it('passes the Cognito logout endpoint its required params', () => {
    expect(authConfig.customParamsEndSessionRequest).toEqual({
      client_id: environment.cognito.clientId,
      logout_uri: environment.cognito.redirectSignOut[0],
    });
  });

  it('keeps the authority and client id wired to the Cognito user pool', () => {
    expect(authConfig.authority).toBe(
      `https://cognito-idp.${environment.cognito.region}.amazonaws.com/${environment.cognito.userPoolId}`,
    );
    expect(authConfig.clientId).toBe(environment.cognito.clientId);
  });

  it('requests the email claim without enabling OIDC diagnostics', () => {
    expect(authConfig.scope).toBe('openid email profile');
    expect(authConfig.logLevel).toBe(LogLevel.None);
  });

  it('sends the sign-out redirect matching the registered post-logout URL', () => {
    expect(authConfig.postLogoutRedirectUri).toBe(environment.cognito.redirectSignOut[0]);
    expect(authConfig.customParamsEndSessionRequest?.['logout_uri']).toBe(
      authConfig.postLogoutRedirectUri,
    );
  });
});
