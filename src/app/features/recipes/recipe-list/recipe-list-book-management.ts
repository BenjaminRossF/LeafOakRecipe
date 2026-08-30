import { Component, DestroyRef, OnInit, inject, input, output, signal } from '@angular/core';
import { ApiErrorResponse } from '@app/core/api/api-error';
import { BOOK_API, BookApi } from '@app/core/api/book-api';
import { BookCatalogService } from '@app/core/books/book-catalog.service';
import { Book, normalizeBookName } from '@app/core/models/book';
import { RecipeDeletionCoordinator } from '@app/core/recipes/recipe-deletion-coordinator';
import { BookModal, BookModalMode, BookModalValue } from '@shared/ui/book-modal/book-modal';
import { BookBadge } from '@shared/ui/book-badge/book-badge';
import { LucideLoaderCircle, LucidePencil, LucidePlus, LucideTrash2 } from '@lucide/angular';

@Component({
  selector: 'app-recipe-list-book-management',
  imports: [BookModal, BookBadge, LucideLoaderCircle, LucidePencil, LucidePlus, LucideTrash2],
  templateUrl: './recipe-list-book-management.html',
})
export class RecipeListBookManagement implements OnInit {
  private readonly api = inject<BookApi>(BOOK_API);
  private readonly deletionCoordinator = inject(RecipeDeletionCoordinator);
  private readonly destroyRef = inject(DestroyRef);
  readonly catalog = inject(BookCatalogService);
  readonly selectedBookId = input<string | null>(null);
  readonly created = output<Book>();
  readonly updated = output<Book>();
  readonly deleted = output<Book>();
  readonly bookFilterCleared = output<void>();
  readonly recipesReloadRequested = output<void>();
  readonly modalOpen = signal(false);
  readonly modalMode = signal<BookModalMode>('create');
  readonly editingBook = signal<Book | null>(null);
  readonly pendingId = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly announcement = signal('');

  ngOnInit(): void {
    void this.catalog.loadFirstPage();
    const removeRestorationListener = this.deletionCoordinator.onRestoration((event) => {
      if (event.kind !== 'book') return;
      if (event.resource.status === 'ACTIVE') this.catalog.reconcile(event.resource);
      this.deletionCoordinator.consumeRestoration(event.operationId);
    });
    this.destroyRef.onDestroy(removeRestorationListener);

    const restored = this.deletionCoordinator.restoredResource();
    if (restored?.kind === 'book' && restored.resource.status === 'ACTIVE') {
      this.catalog.reconcile(restored.resource);
      this.deletionCoordinator.consumeRestoration(restored.operationId);
    }
  }

  openCreate(): void {
    this.error.set(null);
    this.editingBook.set(null);
    this.modalMode.set('create');
    this.modalOpen.set(true);
  }

  openEdit(book: Book): void {
    this.error.set(null);
    this.editingBook.set(book);
    this.modalMode.set('edit');
    this.modalOpen.set(true);
  }

  closeModal(): void {
    this.modalOpen.set(false);
  }

  openManagement(): void {
    this.announcement.set('Book management opened.');
  }

  async save(value: BookModalValue): Promise<void> {
    if (this.pendingId()) return;
    const book = this.editingBook();
    this.pendingId.set(book?.id ?? 'new');
    this.error.set(null);
    const trimmedName = value.bookName.trim();
    const bookName = normalizeBookName(value.bookName);
    if (!bookName) {
      this.error.set('Book name is required.');
      this.pendingId.set(null);
      return;
    }
    if (trimmedName.length > 256) {
      this.error.set('Book names can be at most 256 characters.');
      this.pendingId.set(null);
      return;
    }
    const normalizedValue = { ...value, bookName };
    try {
      const saved = book
        ? await this.api.updateBook(book.id, normalizedValue)
        : await this.api.createBook(normalizedValue);
      if (book) this.updated.emit(saved);
      else this.created.emit(saved);
      this.modalOpen.set(false);
      await this.catalog.refresh();
    } catch (error) {
      if (error instanceof ApiErrorResponse && error.status === 409) {
        this.error.set('A book with this name already exists.');
      } else {
        this.error.set(book ? "Couldn't update the book." : "Couldn't create the book.");
      }
    } finally {
      this.pendingId.set(null);
    }
  }

  async delete(book: Book): Promise<void> {
    if (this.pendingId()) return;
    this.pendingId.set(book.id);
    this.error.set(null);
    try {
      const deleted = await this.deletionCoordinator.delete({
        kind: 'book',
        id: book.id,
        title: book.bookName,
        request: () => this.api.deleteBook(book.id),
      });
      this.deleted.emit(deleted);
      this.catalog.invalidate(book.id);
      if (this.selectedBookId() === book.id) {
        this.announcement.set(`${book.bookName} was deleted. Showing all recipes.`);
        this.bookFilterCleared.emit();
      }
    } catch (error) {
      this.error.set(this.deleteErrorMessage(error, book.bookName));
    } finally {
      this.pendingId.set(null);
    }
  }

  private deleteErrorMessage(error: unknown, bookName: string): string {
    if (!(error instanceof ApiErrorResponse)) return "Couldn't delete the book.";
    if (error.status === 400) return `Couldn't delete “${bookName}”. The request was invalid.`;
    if (error.status === 404) return `Couldn't delete “${bookName}”. It no longer exists.`;
    if (error.status === 409) return `Couldn't delete “${bookName}” right now. Try again later.`;
    return "Couldn't delete the book.";
  }

  initialValue(): BookModalValue {
    const book = this.editingBook();
    return book
      ? { bookName: book.bookName, icon: book.icon, color: book.color }
      : { bookName: '', icon: 'Utensils', color: '#3F5C45' };
  }
}
