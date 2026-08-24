export type BookStatus = 'ACTIVE' | 'PENDING_DELETE';

export interface Book {
  id: string;
  userId: string;
  bookName: string;
  normalizedBookName: string;
  icon: string;
  color: string;
  status: BookStatus;
  undoUntil?: number;
  ttl?: number;
}

export interface RecipeBook {
  userId: string;
  recipeId: string;
  bookId: string;
}

export interface CreateBook {
  bookName: string;
  icon: string;
  color: string;
}

export interface PatchBook {
  bookName?: string;
  icon?: string;
  color?: string;
}

export interface PaginatedBooks {
  books: Book[];
  cursor?: string;
}

/** Trims a display name and applies the backend's maximum length. */
export function normalizeBookName(value: string): string {
  return value.trim().slice(0, 256);
}

/** Produces the backend's per-user duplicate key for a display name. */
export function normalizeBookNameForUniqueness(value: string): string {
  return normalizeBookName(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Returns a canonical uppercase color, or null for an empty/invalid value. */
export function normalizeBookColor(value: string): string | null {
  if (!value) return null;
  return /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : null;
}
