import { Service, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { timeout } from 'rxjs';
import { Recipe } from '@app/core/models/recipe';
import { RecipeApi, PaginatedRecipes, PatchRecipe } from './recipe-api';
import { ApiErrorResponse } from './api-error';
import { AuthService } from '@app/core/auth/auth.service';
import { environment } from '@environments/environment';

const BASE = (path: string) => `${environment.apiUrl}${path}`;
const REQUEST_TIMEOUT_MS = 20_000;

@Service({ autoProvided: false })
export class HttpRecipeApi implements RecipeApi {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  async getRecipes(
    limit = 20,
    cursor?: string,
    abortSignal?: AbortSignal,
  ): Promise<PaginatedRecipes> {
    let url = BASE(`/recipes?limit=${limit}`);
    if (cursor) url += `&cursor=${encodeURIComponent(cursor)}`;
    return this.request<PaginatedRecipes>('GET', url, undefined, abortSignal);
  }

  async getRecipeById(id: string, abortSignal?: AbortSignal): Promise<Recipe | undefined> {
    return this.request<Recipe | undefined>('GET', BASE(`/recipes/${id}`), undefined, abortSignal);
  }

  async createRecipe(abortSignal?: AbortSignal): Promise<Recipe> {
    return this.request<Recipe>('POST', BASE('/recipes'), undefined, abortSignal);
  }

  async updateRecipe(id: string, patch: PatchRecipe, abortSignal?: AbortSignal): Promise<Recipe> {
    return this.request<Recipe>('PATCH', BASE(`/recipes/${id}`), patch, abortSignal);
  }

  private async request<T>(
    method: string,
    url: string,
    body: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    // Do not let the first page request race AuthService.checkAuth() after the
    // OIDC redirect. Otherwise the request is sent without a token, receives a
    // 401, and the list briefly renders its empty state until a reload.
    await this.auth.waitForReady();

    return new Promise<T>((resolve, reject) => {
      const sub = this.http
        .request<T>(method, url, {
          body: method !== 'GET' && body !== undefined ? body : undefined,
        })
        .pipe(timeout(REQUEST_TIMEOUT_MS))
        .subscribe({
          next: (value) => resolve(value),
          error: async (err) => {
            const apiErr = ApiErrorResponse.fromHttp(err);
            if (apiErr.status === 401) {
              const refreshed = await this.auth.refreshToken();
              if (refreshed) {
                const retrySub = this.http
                  .request<T>(method, url, {
                    body: method !== 'GET' && body !== undefined ? body : undefined,
                  })
                  .pipe(timeout(REQUEST_TIMEOUT_MS))
                  .subscribe({
                    next: (v) => resolve(v),
                    error: (e) => reject(ApiErrorResponse.fromHttp(e)),
                  });
                if (signal) {
                  signal.addEventListener('abort', () => retrySub.unsubscribe(), { once: true });
                }
                return;
              }
            }
            reject(apiErr);
          },
        });

      if (signal) {
        const onAbort = () => {
          sub.unsubscribe();
          reject(new DOMException('Aborted', 'AbortError'));
        };
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }
    });
  }
}
