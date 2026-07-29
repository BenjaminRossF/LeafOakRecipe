import { HttpErrorResponse } from '@angular/common/http';

export interface ApiErrorBody {
  error: string;
}

export class ApiErrorResponse extends Error {
  constructor(
    public status: number,
    public body: ApiErrorBody,
  ) {
    super(body.error);
    this.name = 'ApiErrorResponse';
  }

  static fromHttp(err: HttpErrorResponse): ApiErrorResponse {
    const raw = (err.error ?? {}) as Record<string, unknown>;
    const message =
      (typeof raw['error'] === 'string' ? raw['error'] : undefined) ??
      (typeof raw['message'] === 'string' ? raw['message'] : undefined) ??
      'Network error';
    return new ApiErrorResponse(err.status, { error: message });
  }
}
