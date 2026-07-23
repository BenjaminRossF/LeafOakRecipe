import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MockRecipeApi } from './mock-recipe-api';

describe('MockRecipeApi', () => {
  let api: MockRecipeApi;

  beforeEach(() => {
    api = new MockRecipeApi();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns all seeded recipes after delay', async () => {
    const promise = api.getAll();
    await vi.advanceTimersByTimeAsync(300);
    const recipes = await promise;
    expect(recipes.length).toBeGreaterThanOrEqual(6);
    expect(recipes[0]).toEqual(
      expect.objectContaining({
        id: expect.any(Number),
        name: expect.any(String),
        description: expect.any(String),
        price: expect.any(Number),
        ingredients: expect.any(Array),
      }),
    );
  });

  it('returns a recipe by id', async () => {
    const allPromise = api.getAll();
    await vi.advanceTimersByTimeAsync(300);
    const all = await allPromise;
    const target = all[0];

    const onePromise = api.getById(target.id);
    await vi.advanceTimersByTimeAsync(300);
    const one = await onePromise;
    expect(one).toEqual(target);
  });

  it('returns undefined for unknown id', async () => {
    const promise = api.getById(999_999);
    await vi.advanceTimersByTimeAsync(300);
    await expect(promise).resolves.toBeUndefined();
  });

  it('rejects when aborted before delay completes', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(api.getAll(controller.signal)).rejects.toThrow('Aborted');
  });
});
