import { Service, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { timeout } from 'rxjs';
import { Recipe, RecipeDetail } from '@app/core/models/recipe';
import { RecipeApi, PaginatedRecipes, PatchRecipe } from './recipe-api';
import { ApiErrorResponse } from './api-error';
import { AuthService } from '@app/core/auth/auth.service';
import { environment } from '@environments/environment';

const BASE = (path: string) => `${environment.apiUrl}${path}`;
const REQUEST_TIMEOUT_MS = 20_000;
const RETRY_DELAYS_MS = [250, 500] as const;
const MAX_ATTEMPTS = 3;
const segment = (value: string): string => encodeURIComponent(value);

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

  async getRecipeById(id: string, abortSignal?: AbortSignal): Promise<RecipeDetail | undefined> {
    return this.request<RecipeDetail | undefined>(
      'GET',
      BASE(`/recipes/${segment(id)}`),
      undefined,
      abortSignal,
    );
  }

  async createRecipe(abortSignal?: AbortSignal): Promise<Recipe> {
    return this.request<Recipe>('POST', BASE('/recipes'), undefined, abortSignal);
  }

  async updateRecipe(id: string, patch: PatchRecipe, abortSignal?: AbortSignal): Promise<Recipe> {
    return this.request<Recipe>('PATCH', BASE(`/recipes/${segment(id)}`), patch, abortSignal);
  }

  async deleteRecipe(id: string, abortSignal?: AbortSignal): Promise<Recipe> {
    return this.request<Recipe>('DELETE', BASE(`/recipes/${segment(id)}`), undefined, abortSignal);
  }

  async undoDeleteRecipe(id: string, abortSignal?: AbortSignal): Promise<Recipe> {
    return this.request<Recipe>(
      'POST',
      BASE(`/recipes/${segment(id)}/undo-delete`),
      undefined,
      abortSignal,
    );
  }

  private async request<T>(
    method: string,
    url: string,
    body: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const abortError = () => new DOMException('Aborted', 'AbortError');

    if (signal?.aborted) throw abortError();

    // Do not let the first page request race AuthService.checkAuth() after the
    // OIDC redirect. Otherwise the request is sent without a token, receives a
    // 401, and the list briefly renders its empty state until a reload.
    await this.auth.waitForReady();
    if (signal?.aborted) throw abortError();

    return new Promise<T>((resolve, reject) => {
      let settled = false;
      let refreshAttempted = false;
      let attempts = 0;
      let transientRetries = 0;
      let activeSub: { unsubscribe: () => void } | undefined;
      let retryTimer: ReturnType<typeof setTimeout> | undefined;

      const cleanup = () => {
        if (signal) signal.removeEventListener('abort', onAbort);
        if (retryTimer !== undefined) clearTimeout(retryTimer);
      };
      const settle = (action: () => void) => {
        if (settled) return;
        settled = true;
        cleanup();
        action();
      };
      const onAbort = () => {
        activeSub?.unsubscribe();
        if (retryTimer !== undefined) clearTimeout(retryTimer);
        settle(() => reject(abortError()));
      };
      const retryTransient = () => {
        const delay = RETRY_DELAYS_MS[transientRetries++];
        retryTimer = setTimeout(() => {
          retryTimer = undefined;
          startRequest();
        }, delay);
      };
      const startRequest = () => {
        if (settled || signal?.aborted) {
          onAbort();
          return;
        }
        attempts++;
        activeSub = this.http
          .request<T>(method, url, {
            body: method !== 'GET' && body !== undefined ? body : undefined,
          })
          .pipe(timeout(REQUEST_TIMEOUT_MS))
          .subscribe({
            next: (value) => settle(() => resolve(value)),
            error: async (err) => {
              const apiErr = ApiErrorResponse.fromHttp(err);
              if (apiErr.status === 401 && !refreshAttempted && attempts < MAX_ATTEMPTS) {
                if (signal?.aborted || settled) return onAbort();
                refreshAttempted = true;
                let refreshed = false;
                try {
                  if (signal?.aborted || settled) return onAbort();
                  refreshed = await this.auth.refreshToken();
                } catch (refreshError) {
                  settle(() => reject(refreshError));
                  return;
                }
                if (signal?.aborted || settled) return onAbort();
                if (refreshed) return startRequest();
              }
              if ((apiErr.status === 429 || apiErr.status === 504) && attempts < MAX_ATTEMPTS) {
                retryTransient();
                return;
              }
              settle(() => reject(apiErr));
            },
          });
      };

      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
        if (signal.aborted) return onAbort();
      }
      startRequest();
    });
  }
}
