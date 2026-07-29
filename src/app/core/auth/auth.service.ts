import { Service, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '@environments/environment';

interface TokenCache {
  token: string;
  expiresAt: number;
}

/**
 * Manages Cognito Hosted UI OAuth 2.0 PKCE flow.
 * Uses browser-native fetch() + Web Crypto API — no Amplify SDK dependency.
 * The app is deployed to S3 + CloudFront; Cognito is used only for authentication.
 */
@Service()
export class AuthService {
  readonly userId = signal<string | null>(null);
  readonly isAuthenticated = signal(false);
  readonly isLoading = signal(true);

  private tokenCache: TokenCache | null = null;
  private readonly router = inject(Router);

  constructor() {
    this.checkSession();
  }

  private async checkSession(): Promise<void> {
    if (!environment.cognito) {
      this.isLoading.set(false);
      return;
    }
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const code = urlParams.get('code');

      if (code) {
        // Verify OAuth state parameter (CSRF protection)
        const savedState = sessionStorage.getItem('cognitoOAuthState');
        const returnedState = urlParams.get('state');
        if (!savedState || savedState !== returnedState) {
          throw new Error('OAuth state mismatch — possible CSRF attack');
        }
        sessionStorage.removeItem('cognitoOAuthState');

        // Callback from Cognito Hosted UI — exchange authorization code for tokens
        await this.exchangeCodeForTokens(code);
        window.history.replaceState({}, '', window.location.pathname);

        // Restore deep-link after OAuth redirect
        const returnPath = sessionStorage.getItem('authReturnPath');
        if (returnPath) {
          sessionStorage.removeItem('authReturnPath');
          this.router.navigateByUrl(returnPath);
        }
      } else {
        // Try refreshing with cached refresh token
        const refreshToken = localStorage.getItem('cognitoRefreshToken');
        if (refreshToken) {
          await this.refreshTokens(refreshToken);
        }
      }
    } catch {
      this.isAuthenticated.set(false);
    } finally {
      this.isLoading.set(false);
    }
  }

  async login(): Promise<void> {
    if (!environment.cognito) return;
    sessionStorage.setItem('authReturnPath', this.router.url);

    const codeVerifier = this.generateCodeVerifier();
    const codeChallenge = await this.generateCodeChallenge(codeVerifier);
    const oauthState = crypto.randomUUID();
    localStorage.setItem('cognitoCodeVerifier', codeVerifier);
    sessionStorage.setItem('cognitoOAuthState', oauthState);

    const domain = environment.cognito.domain;
    const clientId = environment.cognito.clientId;
    const redirectUri = environment.cognito.redirectSignIn[0];

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: 'openid email profile',
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      state: oauthState,
    });

    window.location.href = `https://${domain}/oauth2/authorize?${params.toString()}`;
  }

  async logout(): Promise<void> {
    this.tokenCache = null;
    this.userId.set(null);
    this.isAuthenticated.set(false);
    localStorage.removeItem('cognitoRefreshToken');
    localStorage.removeItem('cognitoCodeVerifier');

    if (!environment.cognito) return;
    const domain = environment.cognito.domain;
    const clientId = environment.cognito.clientId;
    const logoutUri = environment.cognito.redirectSignOut[0];
    window.location.href =
      `https://${domain}/logout?client_id=${clientId}&logout_uri=${encodeURIComponent(logoutUri)}`;
  }

  getCachedToken(): string | null {
    if (this.tokenCache && Date.now() < this.tokenCache.expiresAt - 5 * 60 * 1000) {
      return this.tokenCache.token;
    }
    return null;
  }

  /** Attempt to refresh the ID token using the stored Cognito refresh token. Returns true on success. */
  async refreshToken(): Promise<boolean> {
    const refreshToken = localStorage.getItem('cognitoRefreshToken');
    if (!refreshToken || !environment.cognito) return false;
    try {
      await this.refreshTokens(refreshToken);
      return true;
    } catch {
      // Refresh failed — clear auth state
      this.tokenCache = null;
      this.userId.set(null);
      this.isAuthenticated.set(false);
      localStorage.removeItem('cognitoRefreshToken');
      return false;
    }
  }

  // ── Token exchange (vanilla fetch to Cognito TOKEN endpoint) ──

  private async exchangeCodeForTokens(code: string): Promise<void> {
    const codeVerifier = localStorage.getItem('cognitoCodeVerifier');
    if (!codeVerifier) throw new Error('Missing code verifier');

    const cfg = environment.cognito!;
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: cfg.clientId,
      code,
      redirect_uri: cfg.redirectSignIn[0],
      code_verifier: codeVerifier,
    });

    const response = await fetch(`https://${cfg.domain}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!response.ok) throw new Error('Token exchange failed');
    const tokens = await response.json();
    this.processTokens(tokens);
    localStorage.setItem('cognitoRefreshToken', tokens.refresh_token);
    localStorage.removeItem('cognitoCodeVerifier');
  }

  private async refreshTokens(refreshToken: string): Promise<void> {
    const cfg = environment.cognito!;
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: cfg.clientId,
      refresh_token: refreshToken,
    });

    const response = await fetch(`https://${cfg.domain}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!response.ok) {
      localStorage.removeItem('cognitoRefreshToken');
      throw new Error('Token refresh failed');
    }

    const tokens = await response.json();
    this.processTokens(tokens);
    if (tokens.refresh_token) {
      localStorage.setItem('cognitoRefreshToken', tokens.refresh_token);
    }
  }

  private processTokens(tokens: { id_token?: string; refresh_token?: string }): void {
    const idToken = tokens.id_token;
    if (!idToken) return;
    const payload = JSON.parse(atob(idToken.split('.')[1]));
    this.userId.set(payload.sub ?? null);
    this.isAuthenticated.set(true);
    this.tokenCache = { token: idToken, expiresAt: payload.exp * 1000 };
  }

  // ── PKCE helpers (browser-native Web Crypto) ──

  private generateCodeVerifier(): string {
    const array = new Uint8Array(64);
    crypto.getRandomValues(array);
    return btoa(String.fromCharCode(...array))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }

  private async generateCodeChallenge(verifier: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(verifier);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return btoa(String.fromCharCode(...new Uint8Array(hash)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }
}
