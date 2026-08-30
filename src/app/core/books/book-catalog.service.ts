import { Service, effect, inject, signal } from '@angular/core';
import { BOOK_API, BookApi } from '@app/core/api/book-api';
import { AuthService } from '@app/core/auth/auth.service';
import { Book } from '@app/core/models/book';

const PAGE_SIZE = 20;

export type SelectedBookResolution =
  | { state: 'active'; book: Book }
  | { state: 'pending'; book: Book }
  | { state: 'unavailable'; book: null };

@Service()
export class BookCatalogService {
  private readonly api = inject<BookApi>(BOOK_API);
  private readonly auth = inject(AuthService);
  private readonly booksById = new Map<string, Book>();
  private abortController: AbortController | undefined;
  private readonly lookupControllers = new Set<AbortController>();
  private generation = 0;
  private lookupGeneration = 0;
  private sessionGeneration = -1;

  readonly books = signal<readonly Book[]>([]);
  readonly cursor = signal<string | undefined>(undefined);
  readonly isLoading = signal(false);
  readonly error = signal<string | null>(null);

  constructor() {
    this.auth.onLogout(() => this.invalidate());
    effect(() => {
      const sessionGeneration =
        typeof this.auth.sessionGeneration === 'function' ? this.auth.sessionGeneration() : 0;
      if (this.sessionGeneration === -1) {
        this.sessionGeneration = sessionGeneration;
        return;
      }
      if (sessionGeneration !== this.sessionGeneration) {
        this.sessionGeneration = sessionGeneration;
        this.invalidate();
      }
    });
  }

  async loadFirstPage(): Promise<void> {
    if (!(await this.canLoad())) return;
    this.abortController?.abort();
    this.abortController = new AbortController();
    const generation = ++this.generation;
    this.booksById.clear();
    this.books.set([]);
    this.cursor.set(undefined);
    this.error.set(null);
    await this.loadPage(generation, this.abortController.signal);
  }

  async loadMore(): Promise<void> {
    if (!this.cursor() || this.isLoading() || !(await this.canLoad())) return;
    const generation = this.generation;
    const signal = this.abortController?.signal;
    await this.loadPage(generation, signal);
  }

  async refresh(): Promise<void> {
    await this.loadFirstPage();
  }

  getCachedBookById(id: string): Book | undefined {
    return this.booksById.get(id);
  }

  reconcile(book: Book): void {
    this.generation++;
    this.lookupGeneration++;
    if (book.status === 'ACTIVE') this.booksById.set(book.id, book);
    else this.booksById.delete(book.id);
    this.books.set([...this.booksById.values()].filter((item) => item.status === 'ACTIVE'));
  }

  async getBookById(id: string): Promise<Book | undefined> {
    const cached = this.getCachedBookById(id);
    if (cached) return cached;
    if (!(await this.canLoad())) return undefined;
    const generation = this.generation;
    const controller = new AbortController();
    this.lookupControllers.add(controller);
    try {
      const book = await this.api.getBookById(id, controller.signal);
      if (this.isCurrent(generation) && book.status === 'ACTIVE') {
        this.cache(book);
        return book;
      }
    } catch {
      // A missing or stale URL book is resolved as unavailable by the feature owner.
    } finally {
      this.lookupControllers.delete(controller);
    }
    return undefined;
  }

  async resolveSelectedBook(id: string): Promise<SelectedBookResolution> {
    if (!(await this.canLoad())) return { state: 'unavailable', book: null };
    const userId = typeof this.auth.userId === 'function' ? this.auth.userId() : null;
    if (!userId) return { state: 'unavailable', book: null };
    const cached = this.getCachedBookById(id);
    if (cached && cached.userId === userId) return { state: 'active', book: cached };

    const generation = this.lookupGeneration;
    const controller = new AbortController();
    this.lookupControllers.add(controller);
    try {
      const book = await this.api.getBookById(id, controller.signal);
      if (
        !this.isCurrentLookup(generation) ||
        book.userId !== userId ||
        (book.status === 'PENDING_DELETE' &&
          (book.undoUntil ?? 0) <= Math.floor(Date.now() / 1000))
      )
        return { state: 'unavailable', book: null };
      if (book.status === 'ACTIVE') this.cache(book);
      return { state: book.status === 'PENDING_DELETE' ? 'pending' : 'active', book };
    } catch {
      return { state: 'unavailable', book: null };
    } finally {
      this.lookupControllers.delete(controller);
    }
  }

  invalidate(id?: string): void {
    this.generation++;
    this.lookupGeneration++;
    this.abortController?.abort();
    this.abortController = undefined;
    for (const controller of this.lookupControllers) controller.abort();
    this.lookupControllers.clear();
    if (id) this.booksById.delete(id);
    else this.booksById.clear();
    this.books.set([...this.booksById.values()].filter((book) => book.status === 'ACTIVE'));
    this.cursor.set(undefined);
    this.isLoading.set(false);
    this.error.set(null);
  }

  private async canLoad(): Promise<boolean> {
    await this.auth.waitForReady();
    return this.auth.isAuthenticated();
  }

  private async loadPage(generation: number, abortSignal?: AbortSignal): Promise<void> {
    if (this.isLoading() || !this.isCurrent(generation)) return;
    this.isLoading.set(true);
    try {
      const page = await this.api.getBooks(PAGE_SIZE, this.cursor(), abortSignal);
      if (!this.isCurrent(generation)) return;
      for (const book of page.books) if (book.status === 'ACTIVE') this.cache(book);
      this.books.set([...this.booksById.values()].filter((book) => book.status === 'ACTIVE'));
      this.cursor.set(page.cursor);
      this.error.set(null);
    } catch {
      if (this.isCurrent(generation)) this.error.set("Couldn't load books.");
    } finally {
      if (this.isCurrent(generation)) this.isLoading.set(false);
    }
  }

  private cache(book: Book): void {
    this.booksById.set(book.id, book);
  }

  private isCurrent(generation: number): boolean {
    return generation === this.generation && this.auth.isAuthenticated();
  }

  private isCurrentLookup(generation: number): boolean {
    return generation === this.lookupGeneration && this.auth.isAuthenticated();
  }
}
