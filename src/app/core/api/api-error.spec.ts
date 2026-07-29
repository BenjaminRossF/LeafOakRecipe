import { describe, it, expect } from 'vitest';
import { HttpErrorResponse } from '@angular/common/http';
import { ApiErrorResponse } from './api-error';

describe('ApiErrorResponse.fromHttp', () => {
  it('parses application error shape { error: "msg" }', () => {
    const err = new HttpErrorResponse({ status: 400, error: { error: 'Bad request' } });
    const parsed = ApiErrorResponse.fromHttp(err);
    expect(parsed.status).toBe(400);
    expect(parsed.body.error).toBe('Bad request');
    expect(parsed.name).toBe('ApiErrorResponse');
    expect(parsed.message).toBe('Bad request');
  });

  it('parses Cognito 401 shape { message: "Unauthorized" }', () => {
    const err = new HttpErrorResponse({ status: 401, error: { message: 'Unauthorized' } });
    const parsed = ApiErrorResponse.fromHttp(err);
    expect(parsed.status).toBe(401);
    expect(parsed.body.error).toBe('Unauthorized');
  });

  it('falls back to "Network error" for empty body', () => {
    const err = new HttpErrorResponse({ status: 0, error: null });
    const parsed = ApiErrorResponse.fromHttp(err);
    expect(parsed.status).toBe(0);
    expect(parsed.body.error).toBe('Network error');
  });

  it('handles status 0 (network offline)', () => {
    const err = new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') });
    const parsed = ApiErrorResponse.fromHttp(err);
    expect(parsed.status).toBe(0);
    expect(parsed.body.error).toBe('Network error');
  });
});
