import { InjectionToken } from '@angular/core';
import { PaginatedRecipes } from '@app/core/api/recipe-api';
import { Book, CreateBook, PaginatedBooks, PatchBook, RecipeBook } from '@app/core/models/book';

export type { PaginatedRecipes };

export interface BookApi {
  getBooks(limit?: number, cursor?: string, abortSignal?: AbortSignal): Promise<PaginatedBooks>;
  getBookById(id: string, abortSignal?: AbortSignal): Promise<Book>;
  createBook(input: CreateBook, abortSignal?: AbortSignal): Promise<Book>;
  updateBook(id: string, patch: PatchBook, abortSignal?: AbortSignal): Promise<Book>;
  deleteBook(id: string, abortSignal?: AbortSignal): Promise<Book>;
  undoDeleteBook(id: string, abortSignal?: AbortSignal): Promise<Book>;
  attachBook(recipeId: string, bookId: string, abortSignal?: AbortSignal): Promise<RecipeBook>;
  detachBook(recipeId: string, bookId: string, abortSignal?: AbortSignal): Promise<void>;
  getRecipeBooks(
    recipeId: string,
    limit?: number,
    cursor?: string,
    abortSignal?: AbortSignal,
  ): Promise<PaginatedBooks>;
  getBookRecipes(
    bookId: string,
    limit?: number,
    cursor?: string,
    abortSignal?: AbortSignal,
  ): Promise<PaginatedRecipes>;
}

export const BOOK_API = new InjectionToken<BookApi>('BOOK_API');
