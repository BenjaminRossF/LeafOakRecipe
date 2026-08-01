import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { environment } from '@environments/environment';
import { firstValueFrom } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly oidcSecurityService = inject(OidcSecurityService);
  private readonly router = inject(Router);
  readonly userId = signal<string | null>(null);
  readonly isAuthenticated = signal(false);
  readonly isLoading = signal(true);

  private cachedToken: string | null = null;

  constructor() {
    this.checkSession();
  }

  private checkSession(): void {
    if (!environment.cognito) {
      this.isLoading.set(false);
      return;
    }

    this.oidcSecurityService.checkAuth().subscribe({
      next: ({ isAuthenticated, userData, accessToken, idToken }) => {
        console.log('[AuthService] OIDC CheckAuth result:', {
          isAuthenticated,
          userData,
          accessToken,
          idToken,
        });
        this.isAuthenticated.set(isAuthenticated);
        this.cachedToken = idToken || accessToken || null;

        if (isAuthenticated && userData) {
          this.userId.set(userData.sub ?? null);

          const returnPath = sessionStorage.getItem('authReturnPath');
          if (returnPath) {
            sessionStorage.removeItem('authReturnPath');
            this.router.navigateByUrl(returnPath);
          }
        } else {
          this.userId.set(null);
        }

        this.isLoading.set(false);
      },
      error: (err) => {
        console.error('[AuthService] OIDC CheckAuth failed:', err);
        this.isAuthenticated.set(false);
        this.userId.set(null);
        this.isLoading.set(false);
      },
    });
  }

  login(): void {
    if (!environment.cognito) return;
    if (!sessionStorage.getItem('authReturnPath')) {
      console.log('[AuthService] Storing return path for post-login redirect:', this.router.url);
      sessionStorage.setItem('authReturnPath', this.router.url);
    }
    this.oidcSecurityService.authorize();
  }

  logout(): void {
    this.userId.set(null);
    this.isAuthenticated.set(false);
    this.cachedToken = null;
    sessionStorage.removeItem('authReturnPath');
    this.oidcSecurityService.logoff().subscribe();
  }

  async refreshToken(): Promise<boolean> {
    try {
      const result = await firstValueFrom(this.oidcSecurityService.forceRefreshSession());
      return result.isAuthenticated;
    } catch {
      return false;
    }
  }

  getCachedToken(): string | null {
    return this.cachedToken;
  }
}
