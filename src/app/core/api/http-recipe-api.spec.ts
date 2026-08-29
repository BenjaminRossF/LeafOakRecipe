import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@app/core/auth/auth.service';
import { ToastService } from '@app/core/toast/toast.service';
import { ApiErrorResponse } from './api-error';
import { HttpRecipeApi } from './http-recipe-api';
import { afterEach, vi } from 'vitest';

const API_URL = 'https://gtea5va9ug.execute-api.us-east-1.amazonaws.com/dev';
const recipe = {
  id: 'recipe-1',
  userId: 'user-1',
  title: 'Forest Toast',
  portion_number: 2,
  ingredients: [],
  steps: [],
  status: 'ACTIVE' as const,
};

const settle = () => new Promise<void>((resolve) => queueMicrotask(resolve));
const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

describe('HttpRecipeApi', () => {
  let api: HttpRecipeApi;
  let http: HttpTestingController;
  let auth: {
    waitForReady: ReturnType<typeof vi.fn>;
    refreshToken: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    auth = {
      waitForReady: vi.fn().mockResolvedValue(undefined),
      refreshToken: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        HttpRecipeApi,
        { provide: AuthService, useValue: auth },
      ],
    });
    api = TestBed.inject(HttpRecipeApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(async () => {
    http?.verify();
    try {
      TestBed.inject(ToastService).invalidate();
    } catch {
      // HTTP tests do not normally instantiate the app-scoped toast service.
    }
    await TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sends DELETE with no body and returns lifecycle fields', async () => {
    const result = api.deleteRecipe('recipe-1');
    await settle();
    const request = http.expectOne(`${API_URL}/recipes/recipe-1`);

    expect(request.request.method).toBe('DELETE');
    expect(request.request.body).toBeNull();
    request.flush({ ...recipe, status: 'PENDING_DELETE', undoUntil: 123, ttl: 456 });

    await expect(result).resolves.toMatchObject({
      status: 'PENDING_DELETE',
      undoUntil: 123,
      ttl: 456,
    });
    expect(auth.waitForReady).toHaveBeenCalledOnce();
  });

  it('returns embedded books from a recipe detail response unchanged', async () => {
    const detail = {
      ...recipe,
      books: [
        {
          id: 'book-1',
          userId: 'user-1',
          bookName: 'Weeknight meals',
          normalizedBookName: 'weeknight meals',
          icon: 'sun',
          color: '#789ABC',
          status: 'ACTIVE' as const,
        },
      ],
    };
    const result = api.getRecipeById('recipe-1');
    await settle();
    const request = http.expectOne(`${API_URL}/recipes/recipe-1`);

    request.flush(detail);

    await expect(result).resolves.toEqual(detail);
    http.expectNone(`${API_URL}/recipes/recipe-1/books?limit=20`);
  });

  it('preserves an empty embedded books array', async () => {
    const result = api.getRecipeById('recipe-1');
    await settle();
    http.expectOne(`${API_URL}/recipes/recipe-1`).flush({ ...recipe, books: [] });

    await expect(result).resolves.toEqual({ ...recipe, books: [] });
  });

  it('sends undo-delete as a bodyless POST', async () => {
    const result = api.undoDeleteRecipe('recipe-1');
    await settle();
    const request = http.expectOne(`${API_URL}/recipes/recipe-1/undo-delete`);

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toBeNull();
    request.flush({ ...recipe, status: 'ACTIVE' });

    await expect(result).resolves.toEqual({ ...recipe, status: 'ACTIVE' });
  });

  it('encodes special-character IDs in every item URL', async () => {
    const id = 'recipe/a?b#c';
    const encodedId = encodeURIComponent(id);
    const operations = [
      {
        request: () => api.getRecipeById(id),
        url: `${API_URL}/recipes/${encodedId}`,
        method: 'GET',
        body: undefined,
      },
      {
        request: () => api.updateRecipe(id, { title: 'Updated' }),
        url: `${API_URL}/recipes/${encodedId}`,
        method: 'PATCH',
        body: { title: 'Updated' },
      },
      {
        request: () => api.deleteRecipe(id),
        url: `${API_URL}/recipes/${encodedId}`,
        method: 'DELETE',
        body: undefined,
      },
      {
        request: () => api.undoDeleteRecipe(id),
        url: `${API_URL}/recipes/${encodedId}/undo-delete`,
        method: 'POST',
        body: undefined,
      },
    ] as const;

    for (const operation of operations) {
      const result = operation.request();
      await settle();
      const request = http.expectOne(operation.url);
      expect(request.request.method).toBe(operation.method);
      expect(request.request.body).toEqual(operation.body ?? null);
      request.flush(recipe);
      await expect(result).resolves.toEqual(recipe);
    }
  });

  it('does not start a request until auth readiness resolves', async () => {
    let resolveReady!: () => void;
    auth.waitForReady.mockImplementation(
      () => new Promise<void>((resolve) => (resolveReady = resolve)),
    );
    const result = api.deleteRecipe('recipe-1');

    http.expectNone(`${API_URL}/recipes/recipe-1`);
    resolveReady();
    await settle();
    const request = http.expectOne(`${API_URL}/recipes/recipe-1`);
    request.flush(recipe);

    await expect(result).resolves.toEqual(recipe);
  });

  it('rejects when aborted after readiness resolves but before the initial request starts', async () => {
    const controller = new AbortController();
    let resolveReady!: () => void;
    auth.waitForReady.mockImplementation(
      () => new Promise<void>((resolve) => (resolveReady = resolve)),
    );
    const result = api.deleteRecipe('recipe-1', controller.signal);

    resolveReady();
    controller.abort();

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    http.expectNone(`${API_URL}/recipes/recipe-1`);
  });

  it.each([400, 404])('propagates HTTP %s errors', async (status) => {
    const result = api.deleteRecipe('recipe-1');
    await settle();
    http
      .expectOne(`${API_URL}/recipes/recipe-1`)
      .flush(
        { error: status === 404 ? 'Not found' : 'Invalid request' },
        { status, statusText: 'API error' },
      );

    await expect(result).rejects.toMatchObject({
      name: 'ApiErrorResponse',
      status,
      body: { error: status === 404 ? 'Not found' : 'Invalid request' },
    });
    expect(auth.refreshToken).not.toHaveBeenCalled();
  });

  it('rejects before auth readiness without starting a request', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(api.deleteRecipe('recipe-1', controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(auth.waitForReady).not.toHaveBeenCalled();
    http.expectNone(`${API_URL}/recipes/recipe-1`);
  });

  it('rejects when aborted while the initial request is in flight', async () => {
    const controller = new AbortController();
    const result = api.deleteRecipe('recipe-1', controller.signal);
    await settle();
    const request = http.expectOne(`${API_URL}/recipes/recipe-1`);

    controller.abort();

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(request.cancelled).toBe(true);
  });

  it('does not retry when aborted while refreshing after a 401', async () => {
    const controller = new AbortController();
    let resolveRefresh!: (value: boolean) => void;
    auth.refreshToken.mockImplementation(
      () => new Promise<boolean>((resolve) => (resolveRefresh = resolve)),
    );
    const result = api.deleteRecipe('recipe-1', controller.signal);
    await settle();
    http
      .expectOne(`${API_URL}/recipes/recipe-1`)
      .flush({ error: 'Expired token' }, { status: 401, statusText: 'Unauthorized' });
    await settle();
    expect(auth.refreshToken).toHaveBeenCalledOnce();

    controller.abort();
    resolveRefresh(true);

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    http.expectNone(`${API_URL}/recipes/recipe-1`);
  });

  it('does not enter refresh when aborted immediately before refresh', async () => {
    const controller = new AbortController();
    auth.refreshToken.mockImplementation(() => {
      controller.abort();
      return Promise.resolve(true);
    });
    const result = api.deleteRecipe('recipe-1', controller.signal);
    await settle();
    http
      .expectOne(`${API_URL}/recipes/recipe-1`)
      .flush({ error: 'Expired token' }, { status: 401, statusText: 'Unauthorized' });

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(auth.refreshToken).toHaveBeenCalledOnce();
    http.expectNone(`${API_URL}/recipes/recipe-1`);
  });

  it('does not start the retry when aborted after refresh resolves', async () => {
    const controller = new AbortController();
    let resolveRefresh!: (value: boolean) => void;
    auth.refreshToken.mockImplementation(
      () => new Promise<boolean>((resolve) => (resolveRefresh = resolve)),
    );
    const result = api.deleteRecipe('recipe-1', controller.signal);
    await settle();
    http
      .expectOne(`${API_URL}/recipes/recipe-1`)
      .flush({ error: 'Expired token' }, { status: 401, statusText: 'Unauthorized' });
    await settle();

    resolveRefresh(true);
    controller.abort();

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    http.expectNone(`${API_URL}/recipes/recipe-1`);
  });

  it('retries a 401 mutation with the identical method and body', async () => {
    auth.refreshToken.mockResolvedValue(true);
    const result = api.undoDeleteRecipe('recipe-1');
    await settle();
    http
      .expectOne(`${API_URL}/recipes/recipe-1/undo-delete`)
      .flush({ error: 'Expired token' }, { status: 401, statusText: 'Unauthorized' });
    await settle();

    const retry = http.expectOne(`${API_URL}/recipes/recipe-1/undo-delete`);
    expect(retry.request.method).toBe('POST');
    expect(retry.request.body).toBeNull();
    retry.flush(recipe);

    await expect(result).resolves.toEqual(recipe);
    expect(auth.refreshToken).toHaveBeenCalledOnce();
  });

  it('propagates the original 401 when refresh fails without retrying', async () => {
    auth.refreshToken.mockResolvedValue(false);
    const result = api.deleteRecipe('recipe-1');
    await settle();
    http
      .expectOne(`${API_URL}/recipes/recipe-1`)
      .flush({ error: 'Expired token' }, { status: 401, statusText: 'Unauthorized' });

    await expect(result).rejects.toMatchObject({ status: 401, body: { error: 'Expired token' } });
    http.expectNone(`${API_URL}/recipes/recipe-1`);
  });

  it('propagates a second 401 without refreshing again', async () => {
    auth.refreshToken.mockResolvedValue(true);
    const result = api.deleteRecipe('recipe-1');
    await settle();
    http
      .expectOne(`${API_URL}/recipes/recipe-1`)
      .flush({ error: 'Expired token' }, { status: 401, statusText: 'Unauthorized' });
    await settle();

    http
      .expectOne(`${API_URL}/recipes/recipe-1`)
      .flush({ error: 'Still unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    await expect(result).rejects.toMatchObject({
      status: 401,
      body: { error: 'Still unauthorized' },
    });
    expect(auth.refreshToken).toHaveBeenCalledOnce();
  });

  it.each([429, 504])('retries %s twice with bounded backoff', async (status) => {
    const result = api.getRecipeById('recipe-1');
    await settle();
    http.expectOne(`${API_URL}/recipes/recipe-1`).flush({}, { status, statusText: 'Transient' });

    await wait(275);
    http.expectOne(`${API_URL}/recipes/recipe-1`).flush({}, { status, statusText: 'Transient' });

    await wait(525);
    const finalRequest = http.expectOne(`${API_URL}/recipes/recipe-1`);
    finalRequest.flush({ ...recipe, books: [] });

    await expect(result).resolves.toEqual({ ...recipe, books: [] });
  });

  it.each([429, 504])('caps mixed 401 then %s recovery at three total requests', async (status) => {
    auth.refreshToken.mockResolvedValue(true);
    const result = api.getRecipeById('recipe-1');
    await settle();
    http
      .expectOne(`${API_URL}/recipes/recipe-1`)
      .flush({ error: 'Expired token' }, { status: 401, statusText: 'Unauthorized' });
    await settle();
    http.expectOne(`${API_URL}/recipes/recipe-1`).flush({}, { status, statusText: 'Transient' });

    await wait(275);
    http.expectOne(`${API_URL}/recipes/recipe-1`).flush({ ...recipe, books: [] });
    await expect(result).resolves.toEqual({ ...recipe, books: [] });
    expect(auth.refreshToken).toHaveBeenCalledOnce();
  });

  it.each([429, 504])('caps %s then 401 recovery at three total requests', async (status) => {
    auth.refreshToken.mockResolvedValue(true);
    const result = api.getRecipeById('recipe-1');
    await settle();
    http.expectOne(`${API_URL}/recipes/recipe-1`).flush({}, { status, statusText: 'Transient' });

    await wait(275);
    http
      .expectOne(`${API_URL}/recipes/recipe-1`)
      .flush({ error: 'Expired token' }, { status: 401, statusText: 'Unauthorized' });
    await settle();
    http
      .expectOne(`${API_URL}/recipes/recipe-1`)
      .flush({ error: 'Still unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    await expect(result).rejects.toMatchObject({
      status: 401,
      body: { error: 'Still unauthorized' },
    });
    expect(auth.refreshToken).toHaveBeenCalledOnce();
    http.expectNone(`${API_URL}/recipes/recipe-1`);
  });

  it('rejects and does not retry when aborted during transient backoff', async () => {
    const controller = new AbortController();
    const result = api.getRecipeById('recipe-1', controller.signal);
    await settle();
    http
      .expectOne(`${API_URL}/recipes/recipe-1`)
      .flush({}, { status: 429, statusText: 'Too Many Requests' });

    controller.abort();

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    await wait(275);
    http.expectNone(`${API_URL}/recipes/recipe-1`);
  });

  it.each([400, 404, 409, 500, 501, 599])('does not retry HTTP %s', async (status) => {
    const result = api.getRecipeById('recipe-1');
    await settle();
    http.expectOne(`${API_URL}/recipes/recipe-1`).flush({}, { status, statusText: 'API error' });

    await expect(result).rejects.toMatchObject({ status });
    await wait(275);
    http.expectNone(`${API_URL}/recipes/recipe-1`);
  });
});
