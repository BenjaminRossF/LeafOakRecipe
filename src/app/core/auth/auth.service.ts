import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { OidcSecurityService, PublicEventsService, EventTypes } from 'angular-auth-oidc-client';
import { environment } from '@environments/environment';
import { firstValueFrom } from 'rxjs';

const TOKEN_RENEW_POLL_INTERVAL_MS = 250;
const TOKEN_RENEW_POLL_ATTEMPTS = 4;
const TOKEN_RENEW_DEFER_MS = 2000;
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly oidcSecurityService = inject(OidcSecurityService);
  private readonly publicEvents = inject(PublicEventsService);
  private readonly router = inject(Router);
  readonly userId = signal<string | null>(null);
  readonly userEmail = signal<string | null>(null);
  readonly isAuthenticated = signal(false);
  readonly isLoading = signal(true);
  /** Increments whenever the authenticated session or subject changes. */
  readonly sessionGeneration = signal(0);

  private cachedToken: string | null = null;
  private readonly logoutListeners = new Set<() => void>();
  private resolveReady!: () => void;
  private readonly readyPromise = new Promise<void>((resolve) => {
    this.resolveReady = resolve;
  });

  /** True while the library's periodic silent renew is in flight (public events). */
  private renewInFlight = false;

  constructor() {
    // App-lifetime subscription: PublicEventsService.notify is a hot
    // ReplaySubject(1) — only the most recent event is replayed to late
    // subscribers, so a per-call subscription could read a stale replay; the
    // "renew in flight" flag is tracked from construction instead.
    this.publicEvents.registerForEvents().subscribe((event) => {
      if (event.type === EventTypes.SilentRenewStarted) {
        this.renewInFlight = true;
      } else if (
        event.type === EventTypes.SilentRenewFailed ||
        event.type === EventTypes.NewAuthenticationResult
      ) {
        this.renewInFlight = false;
      }
    });
    this.checkSession();
  }

  private checkSession(): void {
    if (!environment.cognito) {
      this.isLoading.set(false);
      this.resolveReady();
      return;
    }

    this.oidcSecurityService.checkAuth().subscribe({
      next: ({ isAuthenticated, userData, accessToken, idToken }) => {
        this.cachedToken = idToken || accessToken || null;
        // Gate on token presence — "authenticated" with no token would send every
        // request without a Bearer header and 401-loop in refreshToken(). The
        // gate covers the userId/authReturnPath block too (round-2 finding):
        // a token-less result must not leave userId set.
        const isAuthedWithToken = isAuthenticated && this.cachedToken !== null;
        const nextUserId = isAuthedWithToken && userData ? (userData.sub ?? null) : null;
        this.updateSessionIdentity(isAuthedWithToken, nextUserId);

        if (isAuthedWithToken && userData) {
          this.userEmail.set(
            typeof userData.email === 'string' && userData.email.trim() !== ''
              ? userData.email
              : null,
          );

          const returnPath = sessionStorage.getItem('authReturnPath');
          if (returnPath) {
            sessionStorage.removeItem('authReturnPath');
            this.router.navigateByUrl(returnPath);
          }
        } else {
          this.userEmail.set(null);
        }

        this.isLoading.set(false);
        this.resolveReady();
      },
      error: () => {
        console.error('[AuthService] OIDC check failed');
        this.updateSessionIdentity(false, null);
        this.userEmail.set(null);
        this.isLoading.set(false);
        this.resolveReady();
      },
    });
  }

  /** Resolves after the initial OIDC session check has finished. */
  waitForReady(): Promise<void> {
    return this.readyPromise;
  }

  login(): void {
    if (!environment.cognito) return;
    if (!sessionStorage.getItem('authReturnPath')) {
      sessionStorage.setItem('authReturnPath', this.router.url);
    }
    this.oidcSecurityService.authorize();
  }

  logout(): void {
    for (const listener of this.logoutListeners) listener();
    this.updateSessionIdentity(false, null);
    this.userEmail.set(null);
    this.cachedToken = null;
    sessionStorage.removeItem('authReturnPath');
    this.oidcSecurityService.logoff().subscribe();
  }

  onLogout(listener: () => void): () => void {
    this.logoutListeners.add(listener);
    return () => this.logoutListeners.delete(listener);
  }

  async refreshToken(): Promise<boolean> {
    // The token that was just rejected by the API (401). Any token that differs
    // from it proves a refresh actually happened; the same token must not be
    // trusted again.
    const rejectedToken = this.cachedToken;

    let refreshResolved = false;
    try {
      await firstValueFrom(this.oidcSecurityService.forceRefreshSession());
      refreshResolved = true;
    } catch {
      // Force refresh failed outright — fall through; if a silent renew is in
      // flight the event-gated defer below still gets a chance to land.
    }

    if (refreshResolved) {
      // forceRefreshSession can be a silent-renew NO-OP: while the library's
      // background renew (silentRenew: true, app.config.ts) is running,
      // startRefreshSession short-circuits and the result merely re-reads the
      // same storage. Only a token that DIFFERS from the rejected one proves a
      // refresh happened. Poll briefly so an in-flight renew has time to land.
      for (let attempt = 0; attempt <= TOKEN_RENEW_POLL_ATTEMPTS; attempt++) {
        const token = await this.readTokenFromLibrary();
        if (token && token !== rejectedToken) {
          return this.acceptToken(token);
        }
        if (attempt < TOKEN_RENEW_POLL_ATTEMPTS) {
          await wait(TOKEN_RENEW_POLL_INTERVAL_MS);
        }
      }
    }

    // No new token. If the library's periodic silent renew is STILL in flight
    // (EventTypes.SilentRenewStarted observed via the persistent PublicEventsService
    // subscription), do NOT declare the session dead yet — its token may land
    // after our short poll. Defer (bounded) until the renew ends.
    if (this.renewInFlight) {
      const deferUntil = Date.now() + TOKEN_RENEW_DEFER_MS;
      while (this.renewInFlight && Date.now() < deferUntil) {
        await wait(TOKEN_RENEW_POLL_INTERVAL_MS);
        const token = await this.readTokenFromLibrary();
        if (token && token !== rejectedToken) {
          return this.acceptToken(token);
        }
      }
      // One last read after the loop: catches a token that landed exactly at the
      // defer-window edge, or was persisted just before the renew-end event
      // (NewAuthenticationResult fires after setAuthorizationData) — strictly
      // better than clearing state immediately after an expired window.
      const token = await this.readTokenFromLibrary();
      if (token && token !== rejectedToken) {
        return this.acceptToken(token);
      }
    }

    // Genuinely dead: force refresh failed, or the in-flight renew failed
    // (SilentRenewFailed — the library already reset its storage via
    // resetAuthorizationData), or no renew ever started. Mirror that locally.
    this.cachedToken = null;
    this.updateSessionIdentity(false, null);
    this.userEmail.set(null);
    return false;
  }

  /** Freshest token in library storage; idToken-first (same precedence as checkSession's cache). Never rejects — a getter failure yields null so refreshToken keeps its never-reject Promise<boolean> contract. */
  private async readTokenFromLibrary(): Promise<string | null> {
    try {
      const idToken = await firstValueFrom(this.oidcSecurityService.getIdToken());
      const accessToken = await firstValueFrom(this.oidcSecurityService.getAccessToken());
      return idToken || accessToken || null;
    } catch {
      return null;
    }
  }

  private acceptToken(token: string): boolean {
    this.cachedToken = token;
    this.isAuthenticated.set(true);
    return true;
  }

  private updateSessionIdentity(isAuthenticated: boolean, userId: string | null): void {
    if (this.isAuthenticated() !== isAuthenticated || this.userId() !== userId) {
      this.sessionGeneration.update((generation) => generation + 1);
    }
    this.isAuthenticated.set(isAuthenticated);
    this.userId.set(userId);
  }

  getCachedToken(): string | null {
    return this.cachedToken;
  }
}
