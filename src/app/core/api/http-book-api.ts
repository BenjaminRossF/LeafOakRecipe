import { HttpClient } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { timeout } from 'rxjs';
import { environment } from '@environments/environment';
import { AuthService } from '@app/core/auth/auth.service';
import { ApiErrorResponse } from './api-error';
import { BookApi } from './book-api';
import { Book, CreateBook, PaginatedBooks, PatchBook, RecipeBook } from '@app/core/models/book';
import { PaginatedRecipes } from './recipe-api';

const BASE = (path: string) => `${environment.apiUrl}${path}`;
const REQUEST_TIMEOUT_MS = 20_000;
const RETRY_DELAYS_MS = [250, 500] as const;
const MAX_ATTEMPTS = 3;
const segment = (value: string): string => encodeURIComponent(value);

@Service({ autoProvided: false })
export class HttpBookApi implements BookApi {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  async getBooks(limit = 20, cursor?: string, abortSignal?: AbortSignal): Promise<PaginatedBooks> {
    return this.request<PaginatedBooks>(
      'GET',
      this.collectionUrl('/books', limit, cursor),
      undefined,
      abortSignal,
    );
  }

  async getBookById(id: string, abortSignal?: AbortSignal): Promise<Book> {
    return this.request<Book>('GET', BASE(`/books/${segment(id)}`), undefined, abortSignal);
  }

  async createBook(input: CreateBook, abortSignal?: AbortSignal): Promise<Book> {
    return this.request<Book>('POST', BASE('/books'), input, abortSignal);
  }

  async updateBook(id: string, patch: PatchBook, abortSignal?: AbortSignal): Promise<Book> {
    return this.request<Book>('PATCH', BASE(`/books/${segment(id)}`), patch, abortSignal);
  }

  async deleteBook(id: string, abortSignal?: AbortSignal): Promise<Book> {
    return this.request<Book>('DELETE', BASE(`/books/${segment(id)}`), undefined, abortSignal);
  }

  async undoDeleteBook(id: string, abortSignal?: AbortSignal): Promise<Book> {
    return this.request<Book>(
      'POST',
      BASE(`/books/${segment(id)}/undo-delete`),
      undefined,
      abortSignal,
    );
  }

  async attachBook(
    recipeId: string,
    bookId: string,
    abortSignal?: AbortSignal,
  ): Promise<RecipeBook> {
    // The handler takes both IDs from the path and does not parse a request body.
    return this.request<RecipeBook>(
      'POST',
      BASE(`/recipes/${segment(recipeId)}/books/${segment(bookId)}`),
      undefined,
      abortSignal,
    );
  }

  async detachBook(recipeId: string, bookId: string, abortSignal?: AbortSignal): Promise<void> {
    await this.request<unknown>(
      'DELETE',
      BASE(`/recipes/${segment(recipeId)}/books/${segment(bookId)}`),
      undefined,
      abortSignal,
    );
  }

  async getRecipeBooks(
    recipeId: string,
    limit = 20,
    cursor?: string,
    abortSignal?: AbortSignal,
  ): Promise<PaginatedBooks> {
    return this.request<PaginatedBooks>(
      'GET',
      this.collectionUrl(`/recipes/${segment(recipeId)}/books`, limit, cursor),
      undefined,
      abortSignal,
    );
  }

  async getBookRecipes(
    bookId: string,
    limit = 20,
    cursor?: string,
    abortSignal?: AbortSignal,
  ): Promise<PaginatedRecipes> {
    return this.request<PaginatedRecipes>(
      'GET',
      this.collectionUrl(`/books/${segment(bookId)}/recipes`, limit, cursor),
      undefined,
      abortSignal,
    );
  }

  private collectionUrl(path: string, limit: number, cursor?: string): string {
    let url = `${path}?limit=${limit}`;
    if (cursor !== undefined) url += `&cursor=${encodeURIComponent(cursor)}`;
    return BASE(url);
  }

  private async request<T>(
    method: string,
    url: string,
    body: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const abortError = () => new DOMException('Aborted', 'AbortError');
    if (signal?.aborted) throw abortError();

    await this.auth.waitForReady();
    if (signal?.aborted) throw abortError();

    return new Promise<T>((resolve, reject) => {
      let settled = false;
      let refreshAttempted = false;
      let attempts = 0;
      let transientRetries = 0;
      let activeSub: { unsubscribe: () => void } | undefined;
      let retryTimer: ReturnType<typeof setTimeout> | undefined;
      const cleanup = () => signal?.removeEventListener('abort', onAbort);
      const clearRetryTimer = () => {
        if (retryTimer !== undefined) clearTimeout(retryTimer);
      };
      const settle = (action: () => void) => {
        if (settled) return;
        settled = true;
        clearRetryTimer();
        cleanup();
        action();
      };
      const onAbort = () => {
        activeSub?.unsubscribe();
        clearRetryTimer();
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
        if (settled || signal?.aborted) return onAbort();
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
                  refreshed = await this.auth.refreshToken();
                } catch (refreshError) {
                  return settle(() => reject(refreshError));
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
