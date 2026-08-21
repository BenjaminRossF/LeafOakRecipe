import { Service, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { timeout } from 'rxjs';
import { User } from '@app/core/models/user';
import { UserApi } from './user-api';
import { ApiErrorResponse } from './api-error';
import { AuthService } from '@app/core/auth/auth.service';
import { environment } from '@environments/environment';

const BASE = (path: string) => `${environment.apiUrl}${path}`;
const REQUEST_TIMEOUT_MS = 20_000;

@Service({ autoProvided: false })
export class HttpUserApi implements UserApi {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  async createUser(name: string, email: string, abortSignal?: AbortSignal): Promise<User> {
    return this.request<User>('POST', BASE('/users'), { name, email }, abortSignal);
  }

  async getUserById(id: string, abortSignal?: AbortSignal): Promise<User | undefined> {
    return this.request<User | undefined>('GET', BASE(`/users/${id}`), undefined, abortSignal);
  }

  private async request<T>(
    method: string,
    url: string,
    body: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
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
