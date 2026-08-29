import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@app/core/auth/auth.service';
import { environment } from '@environments/environment';
import {
  normalizeBookColor,
  normalizeBookName,
  normalizeBookNameForUniqueness,
} from '@app/core/models/book';
import { afterEach, vi } from 'vitest';
import { HttpBookApi } from './http-book-api';

const API_URL = environment.apiUrl;
const book = {
  id: 'book-1',
  userId: 'user-1',
  bookName: 'Weeknight meals',
  normalizedBookName: 'weeknight meals',
  icon: 'Utensils',
  color: '#3F5C45',
  status: 'ACTIVE' as const,
};
const recipe = {
  id: 'recipe-1',
  userId: 'user-1',
  title: 'Toast',
  portion_number: 1,
  ingredients: [],
  steps: [],
  status: 'ACTIVE' as const,
};
const settle = () => new Promise<void>((resolve) => queueMicrotask(resolve));
const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

describe('HttpBookApi', () => {
  let api: HttpBookApi;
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
        HttpBookApi,
        { provide: AuthService, useValue: auth },
      ],
    });
    api = TestBed.inject(HttpBookApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(async () => {
    http?.verify();
    await TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('gets a paginated book collection with encoded cursor', async () => {
    const result = api.getBooks(10, 'cursor+/=');
    await settle();
    const request = http.expectOne(`${API_URL}/books?limit=10&cursor=cursor%2B%2F%3D`);
    expect(request.request.method).toBe('GET');
    request.flush({ books: [book], cursor: 'next' });
    await expect(result).resolves.toEqual({ books: [book], cursor: 'next' });
  });

  it('gets a book directly and propagates not-found errors', async () => {
    const result = api.getBookById('book-1');
    await settle();
    http.expectOne(`${API_URL}/books/book-1`).flush(book);
    await expect(result).resolves.toEqual(book);

    const missing = api.getBookById('missing');
    await settle();
    http
      .expectOne(`${API_URL}/books/missing`)
      .flush({ error: 'Book not found' }, { status: 404, statusText: 'Not found' });
    await expect(missing).rejects.toMatchObject({ status: 404, body: { error: 'Book not found' } });
  });

  it('encodes every book and relationship path segment', async () => {
    const id = 'book/a?b';
    const recipeId = 'recipe/a?b';
    const result = api.getBookById(id);
    await settle();
    http.expectOne(`${API_URL}/books/book%2Fa%3Fb`).flush(book);
    await result;

    const attached = api.attachBook(recipeId, id);
    await settle();
    http.expectOne(`${API_URL}/recipes/recipe%2Fa%3Fb/books/book%2Fa%3Fb`).flush({
      userId: 'user-1',
      recipeId,
      bookId: id,
    });
    await attached;
  });

  it('sends create and patch bodies exactly as supplied', async () => {
    const created = api.createBook({ bookName: 'Meals', icon: 'Soup', color: '#AABBCC' });
    await settle();
    const createRequest = http.expectOne(`${API_URL}/books`);
    expect(createRequest.request.method).toBe('POST');
    expect(createRequest.request.body).toEqual({
      bookName: 'Meals',
      icon: 'Soup',
      color: '#AABBCC',
    });
    createRequest.flush(book, { status: 201, statusText: 'Created' });
    await expect(created).resolves.toEqual(book);

    const updated = api.updateBook('book-1', { color: '#FFFFFF' });
    await settle();
    const patchRequest = http.expectOne(`${API_URL}/books/book-1`);
    expect(patchRequest.request.method).toBe('PATCH');
    expect(patchRequest.request.body).toEqual({ color: '#FFFFFF' });
    patchRequest.flush(book);
    await expect(updated).resolves.toEqual(book);
  });

  it('sends bodyless lifecycle, attach, and detach requests', async () => {
    const deleted = api.deleteBook('book-1');
    await settle();
    const deleteRequest = http.expectOne(`${API_URL}/books/book-1`);
    expect(deleteRequest.request.method).toBe('DELETE');
    expect(deleteRequest.request.body).toBeNull();
    deleteRequest.flush({ ...book, status: 'PENDING_DELETE', undoUntil: 1, ttl: 2 });
    await expect(deleted).resolves.toMatchObject({
      status: 'PENDING_DELETE',
      undoUntil: 1,
      ttl: 2,
    });

    const undone = api.undoDeleteBook('book-1');
    await settle();
    const undoRequest = http.expectOne(`${API_URL}/books/book-1/undo-delete`);
    expect(undoRequest.request.method).toBe('POST');
    expect(undoRequest.request.body).toBeNull();
    undoRequest.flush(book);
    await expect(undone).resolves.toEqual(book);

    const attached = api.attachBook('recipe-1', 'book-1');
    await settle();
    const attachRequest = http.expectOne(`${API_URL}/recipes/recipe-1/books/book-1`);
    expect(attachRequest.request.method).toBe('POST');
    expect(attachRequest.request.body).toBeNull();
    attachRequest.flush({ userId: 'user-1', recipeId: 'recipe-1', bookId: 'book-1' });
    await expect(attached).resolves.toEqual({
      userId: 'user-1',
      recipeId: 'recipe-1',
      bookId: 'book-1',
    });

    const detached = api.detachBook('recipe-1', 'book-1');
    await settle();
    const detachRequest = http.expectOne(`${API_URL}/recipes/recipe-1/books/book-1`);
    expect(detachRequest.request.method).toBe('DELETE');
    expect(detachRequest.request.body).toBeNull();
    detachRequest.flush({});
    await expect(detached).resolves.toBeUndefined();
  });

  it('gets relationship pages with direct resource arrays', async () => {
    const books = api.getRecipeBooks('recipe-1', 5, 'next page');
    await settle();
    http
      .expectOne(`${API_URL}/recipes/recipe-1/books?limit=5&cursor=next%20page`)
      .flush({ books: [book] });
    await expect(books).resolves.toEqual({ books: [book] });

    const recipes = api.getBookRecipes('book-1', 7, 'cursor+/=');
    await settle();
    http
      .expectOne(`${API_URL}/books/book-1/recipes?limit=7&cursor=cursor%2B%2F%3D`)
      .flush({ recipes: [recipe], cursor: 'more' });
    await expect(recipes).resolves.toEqual({ recipes: [recipe], cursor: 'more' });
  });

  it('waits for auth readiness, supports cancellation, and retries one 401', async () => {
    let ready!: () => void;
    auth.waitForReady.mockImplementation(() => new Promise<void>((resolve) => (ready = resolve)));
    const result = api.getBookById('book-1');
    http.expectNone(`${API_URL}/books/book-1`);
    ready();
    await settle();
    auth.refreshToken.mockResolvedValue(true);
    http
      .expectOne(`${API_URL}/books/book-1`)
      .flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    await settle();
    const retry = http.expectOne(`${API_URL}/books/book-1`);
    retry.flush(book);
    await expect(result).resolves.toEqual(book);
    expect(auth.refreshToken).toHaveBeenCalledOnce();

    auth.waitForReady.mockResolvedValue(undefined);
    const controller = new AbortController();
    const cancelled = api.getBookById('book-1', controller.signal);
    await settle();
    const request = http.expectOne(`${API_URL}/books/book-1`);
    controller.abort();
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });
    expect(request.cancelled).toBe(true);
  });

  it('propagates the original 401 when token refresh fails without retrying', async () => {
    auth.refreshToken.mockResolvedValue(false);
    const result = api.attachBook('recipe-1', 'book-1');
    await settle();
    http
      .expectOne(`${API_URL}/recipes/recipe-1/books/book-1`)
      .flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    await expect(result).rejects.toMatchObject({
      name: 'ApiErrorResponse',
      status: 401,
      body: { error: 'Unauthorized' },
    });
    expect(auth.refreshToken).toHaveBeenCalledOnce();
    http.expectNone(`${API_URL}/recipes/recipe-1/books/book-1`);
  });

  it('propagates a second 401 without refreshing again', async () => {
    auth.refreshToken.mockResolvedValue(true);
    const result = api.detachBook('recipe-1', 'book-1');
    await settle();
    http
      .expectOne(`${API_URL}/recipes/recipe-1/books/book-1`)
      .flush({ error: 'Expired token' }, { status: 401, statusText: 'Unauthorized' });
    await settle();

    http
      .expectOne(`${API_URL}/recipes/recipe-1/books/book-1`)
      .flush({ error: 'Still unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    await expect(result).rejects.toMatchObject({
      status: 401,
      body: { error: 'Still unauthorized' },
    });
    expect(auth.refreshToken).toHaveBeenCalledOnce();
  });

  it.each([429, 504])('retries %s twice with bounded backoff', async (status) => {
    const result = api.getRecipeBooks('recipe-1');
    await settle();
    http
      .expectOne(`${API_URL}/recipes/recipe-1/books?limit=20`)
      .flush({}, { status, statusText: 'Transient' });

    await wait(275);
    http
      .expectOne(`${API_URL}/recipes/recipe-1/books?limit=20`)
      .flush({}, { status, statusText: 'Transient' });

    await wait(525);
    const finalRequest = http.expectOne(`${API_URL}/recipes/recipe-1/books?limit=20`);
    finalRequest.flush({ books: [book] });

    await expect(result).resolves.toEqual({ books: [book] });
  });

  it.each([429, 504])('caps mixed 401 then %s recovery at three total requests', async (status) => {
    auth.refreshToken.mockResolvedValue(true);
    const result = api.getBooks();
    await settle();
    http
      .expectOne(`${API_URL}/books?limit=20`)
      .flush({ error: 'Expired token' }, { status: 401, statusText: 'Unauthorized' });
    await settle();
    http.expectOne(`${API_URL}/books?limit=20`).flush({}, { status, statusText: 'Transient' });

    await wait(275);
    http.expectOne(`${API_URL}/books?limit=20`).flush({ books: [book] });
    await expect(result).resolves.toEqual({ books: [book] });
    expect(auth.refreshToken).toHaveBeenCalledOnce();
  });

  it.each([429, 504])('caps %s then 401 recovery at three total requests', async (status) => {
    auth.refreshToken.mockResolvedValue(true);
    const result = api.getBooks();
    await settle();
    http.expectOne(`${API_URL}/books?limit=20`).flush({}, { status, statusText: 'Transient' });

    await wait(275);
    http
      .expectOne(`${API_URL}/books?limit=20`)
      .flush({ error: 'Expired token' }, { status: 401, statusText: 'Unauthorized' });
    await settle();
    http
      .expectOne(`${API_URL}/books?limit=20`)
      .flush({ error: 'Still unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    await expect(result).rejects.toMatchObject({
      status: 401,
      body: { error: 'Still unauthorized' },
    });
    expect(auth.refreshToken).toHaveBeenCalledOnce();
    http.expectNone(`${API_URL}/books?limit=20`);
  });

  it.each([429, 504])(
    'aborts during %s backoff without starting another request',
    async (status) => {
      const controller = new AbortController();
      const result = api.getBooks(20, undefined, controller.signal);
      await settle();
      http.expectOne(`${API_URL}/books?limit=20`).flush({}, { status, statusText: 'Transient' });

      controller.abort();
      await expect(result).rejects.toMatchObject({ name: 'AbortError' });
      await wait(275);
      http.expectNone(`${API_URL}/books?limit=20`);
    },
  );

  it.each([400, 404, 409, 500, 501, 599])('does not retry HTTP %s', async (status) => {
    const result = api.deleteBook('book-1');
    await settle();
    http
      .expectOne(`${API_URL}/books/book-1`)
      .flush({ error: 'API failure' }, { status, statusText: 'API error' });
    await expect(result).rejects.toMatchObject({ status, body: { error: 'API failure' } });
    await wait(275);
    http.expectNone(`${API_URL}/books/book-1`);
    expect(auth.refreshToken).not.toHaveBeenCalled();
  });

  it.each([404, 409])('does not retry relationship failure %s', async (status) => {
    const result = api.attachBook('recipe-1', 'book-1');
    await settle();
    http
      .expectOne(`${API_URL}/recipes/recipe-1/books/book-1`)
      .flush({ error: 'Relationship failure' }, { status, statusText: 'API error' });

    await expect(result).rejects.toMatchObject({ status, body: { error: 'Relationship failure' } });
    await wait(275);
    http.expectNone(`${API_URL}/recipes/recipe-1/books/book-1`);
  });
});

describe('book normalization', () => {
  it('trims and caps names at 256 characters', () => {
    expect(normalizeBookName(`  ${'a'.repeat(300)}  `)).toBe('a'.repeat(256));
  });

  it('normalizes Unicode duplicates consistently', () => {
    expect(normalizeBookNameForUniqueness('  Crème Brûlée  ')).toBe('creme brulee');
    expect(normalizeBookNameForUniqueness('CREME BRULEE')).toBe('creme brulee');
  });

  it('returns uppercase canonical hex and rejects invalid or empty colors', () => {
    expect(normalizeBookColor('#a1b2c3')).toBe('#A1B2C3');
    expect(normalizeBookColor('#abcd')).toBeNull();
    expect(normalizeBookColor('')).toBeNull();
  });
});
