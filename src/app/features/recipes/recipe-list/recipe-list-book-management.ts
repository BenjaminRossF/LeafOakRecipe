import {
  AfterViewInit,
  AfterViewChecked,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  ViewChild,
  afterNextRender,
  inject,
  runInInjectionContext,
  input,
  output,
  signal,
} from '@angular/core';
import { ApiErrorResponse } from '@app/core/api/api-error';
import { BOOK_API, BookApi } from '@app/core/api/book-api';
import { BookCatalogService } from '@app/core/books/book-catalog.service';
import { Book, normalizeBookName } from '@app/core/models/book';
import { RecipeDeletionCoordinator } from '@app/core/recipes/recipe-deletion-coordinator';
import {
  BookModal,
  BookModalMode,
  BookModalValue,
  OVERLAY_FOCUSABLE_SELECTOR,
} from '@shared/ui/book-modal/book-modal';
import { BookBadge } from '@shared/ui/book-badge/book-badge';
import { LucideLoaderCircle, LucidePencil, LucidePlus, LucideTrash2 } from '@lucide/angular';

@Component({
  selector: 'app-recipe-list-book-management',
  imports: [BookModal, BookBadge, LucideLoaderCircle, LucidePencil, LucidePlus, LucideTrash2],
  host: {
    '(document:keydown.escape)': 'onEscape($event)',
    '(document:pointerdown)': 'onDocumentPointerDown($event)',
  },
  templateUrl: './recipe-list-book-management.html',
})
export class RecipeListBookManagement
  implements OnInit, AfterViewInit, AfterViewChecked, OnDestroy
{
  private readonly api = inject<BookApi>(BOOK_API);
  private readonly deletionCoordinator = inject(RecipeDeletionCoordinator);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  readonly catalog = inject(BookCatalogService);
  readonly selectedBookId = input<string | null>(null);
  readonly created = output<Book>();
  readonly updated = output<Book>();
  readonly deleted = output<Book>();
  readonly bookFilterCleared = output<void>();
  readonly recipesReloadRequested = output<void>();
  readonly modalOpen = signal(false);
  readonly drawerOpen = signal(false);
  readonly modalMode = signal<BookModalMode>('create');
  readonly editingBook = signal<Book | null>(null);
  readonly pendingId = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly announcement = signal('');
  readonly drawerClosed = output<void>();
  @ViewChild('drawer') readonly drawer?: ElementRef<HTMLElement>;
  @ViewChild('drawerClose') readonly drawerClose?: ElementRef<HTMLButtonElement>;
  readonly modalFocusOrigin = signal<HTMLElement | null>(null);
  private focusOrigin: HTMLElement | null = null;
  private bodyOverflow = '';
  private previousInert = new Map<HTMLElement, boolean>();
  private active = false;
  private destroyed = false;
  private sessionGeneration = 0;
  private nextOperation = 0;
  private pendingOperation: { token: number; session: number } | null = null;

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

  ngAfterViewInit(): void {
    if (this.drawerOpen()) this.afterRenderActivate();
  }

  ngAfterViewChecked(): void {
    if (this.drawerOpen() && !this.active) this.activateDrawer();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.invalidateSession();
    const modalWasOpen = this.modalOpen();
    this.modalOpen.set(false);
    if (modalWasOpen) queueMicrotask(() => this.deactivateDrawer(false));
    else this.deactivateDrawer(false);
  }

  openCreate(event?: Event, showDrawer = true): void {
    if (showDrawer) this.openDrawer();
    this.invalidateSession();
    this.modalFocusOrigin.set(this.eventOrigin(event));
    this.error.set(null);
    this.editingBook.set(null);
    this.modalMode.set('create');
    this.modalOpen.set(true);
  }

  openEdit(book: Book, event?: Event): void {
    this.openDrawer();
    this.invalidateSession();
    this.modalFocusOrigin.set(this.eventOrigin(event));
    this.error.set(null);
    this.editingBook.set(book);
    this.modalMode.set('edit');
    this.modalOpen.set(true);
  }

  closeModal(invalidate = true): void {
    this.modalOpen.set(false);
    if (invalidate) this.invalidateSession();
  }

  onModalDeactivated(): void {
    if (!this.drawerOpen() || this.destroyed) return;
    const drawer = this.drawer?.nativeElement;
    if (drawer?.inert) drawer.inert = false;
    const origin = this.modalFocusOrigin();
    const target =
      origin && document.contains(origin) && !this.hasInertAncestor(origin)
        ? origin
        : this.drawerClose?.nativeElement;
    target?.focus();
  }

  openManage(): void {
    this.openDrawer();
    this.announcement.set('Book management opened.');
  }

  openManagement(): void {
    this.openManage();
  }

  closeDrawer(): void {
    if (!this.drawerOpen()) return;
    const modalWasOpen = this.modalOpen();
    this.invalidateSession();
    this.modalOpen.set(false);
    this.drawerOpen.set(false);
    if (modalWasOpen) {
      runInInjectionContext(this.injector, () =>
        afterNextRender(() => this.finishDrawerClose(true)),
      );
    } else {
      this.finishDrawerClose(true);
    }
  }

  onEscape(event: Event): void {
    if (this.modalOpen()) return;
    event.preventDefault();
    this.closeDrawer();
  }

  onDocumentPointerDown(event: PointerEvent): void {
    if (!this.drawerOpen() || this.modalOpen() || !this.drawer) return;
    if (!this.drawer.nativeElement.contains(event.target as Node)) this.closeDrawer();
  }

  onDrawerKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || !this.drawer || this.modalOpen()) return;
    const focusable = [
      ...this.drawer.nativeElement.querySelectorAll<HTMLElement>(OVERLAY_FOCUSABLE_SELECTOR),
    ];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  async save(value: BookModalValue): Promise<void> {
    if (this.pendingId()) return;
    const session = this.sessionGeneration;
    const token = ++this.nextOperation;
    this.pendingOperation = { token, session };
    const book = this.editingBook();
    this.pendingId.set(book?.id ?? 'new');
    this.error.set(null);
    const trimmedName = value.bookName.trim();
    const bookName = normalizeBookName(value.bookName);
    if (!bookName) {
      this.error.set('Book name is required.');
      this.clearOperation(token, session);
      return;
    }
    if (trimmedName.length > 256) {
      this.error.set('Book names can be at most 256 characters.');
      this.clearOperation(token, session);
      return;
    }
    const normalizedValue = { ...value, bookName };
    try {
      const saved = book
        ? await this.api.updateBook(book.id, normalizedValue)
        : await this.api.createBook(normalizedValue);
      if (!this.isCurrentOperation(token, session)) return;
      if (book) this.updated.emit(saved);
      else this.created.emit(saved);
      this.closeModal(false);
      if (this.isCurrentSession(session) && this.drawerOpen()) await this.catalog.refresh();
      if (!book && this.isCurrentSession(session) && this.drawerOpen()) this.closeDrawer();
    } catch (error) {
      if (error instanceof ApiErrorResponse && error.status === 409) {
        if (this.isCurrentOperation(token, session))
          this.error.set('A book with this name already exists.');
      } else {
        if (this.isCurrentOperation(token, session))
          this.error.set(book ? "Couldn't update the book." : "Couldn't create the book.");
      }
    } finally {
      if (this.pendingOperation?.token === token) {
        this.pendingOperation = null;
        if (this.isCurrentSession(session)) this.pendingId.set(null);
      }
    }
  }

  async delete(book: Book): Promise<void> {
    if (this.pendingId()) return;
    const session = this.sessionGeneration;
    const token = ++this.nextOperation;
    this.pendingOperation = { token, session };
    this.pendingId.set(book.id);
    this.error.set(null);
    try {
      const deleted = await this.deletionCoordinator.delete({
        kind: 'book',
        id: book.id,
        title: book.bookName,
        request: () => this.api.deleteBook(book.id),
      });
      if (!this.isCurrentOperation(token, session)) return;
      this.deleted.emit(deleted);
      this.catalog.invalidate(book.id);
      if (this.selectedBookId() === book.id) {
        this.announcement.set(`${book.bookName} was deleted. Showing all recipes.`);
        this.bookFilterCleared.emit();
      }
    } catch (error) {
      if (this.isCurrentOperation(token, session))
        this.error.set(this.deleteErrorMessage(error, book.bookName));
    } finally {
      if (this.pendingOperation?.token === token) {
        this.pendingOperation = null;
        if (this.isCurrentSession(session)) this.pendingId.set(null);
      }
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

  private openDrawer(): void {
    if (!this.drawerOpen()) {
      this.focusOrigin =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.drawerOpen.set(true);
      this.afterRenderActivate();
    }
  }

  private invalidateSession(): void {
    this.sessionGeneration++;
    this.pendingOperation = null;
    this.pendingId.set(null);
  }

  private isCurrentSession(session: number): boolean {
    return !this.destroyed && session === this.sessionGeneration;
  }

  private isCurrentOperation(token: number, session: number): boolean {
    return this.isCurrentSession(session) && this.pendingOperation?.token === token;
  }

  private clearOperation(token: number, session: number): void {
    if (this.pendingOperation?.token !== token) return;
    this.pendingOperation = null;
    if (this.isCurrentSession(session)) this.pendingId.set(null);
  }

  private eventOrigin(event?: Event): HTMLElement | null {
    return event?.currentTarget instanceof HTMLElement
      ? event.currentTarget
      : document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  }

  private activateDrawer(): void {
    if (this.destroyed || !this.drawerOpen() || !this.drawer || this.active) return;
    this.active = true;
    this.bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    for (const element of this.backgroundElements()) {
      this.previousInert.set(element, element.inert);
      element.inert = true;
    }
    queueMicrotask(() => this.drawer?.nativeElement.querySelector<HTMLElement>('button')?.focus());
  }

  private afterRenderActivate(): void {
    runInInjectionContext(this.injector, () => afterNextRender(() => this.activateDrawer()));
  }

  private deactivateDrawer(restoreFocus: boolean): void {
    if (!this.active) return;
    this.active = false;
    document.body.style.overflow = this.bodyOverflow;
    for (const [element, inert] of this.previousInert) element.inert = inert;
    this.previousInert.clear();
    if (!restoreFocus) return;
    const target =
      this.focusOrigin &&
      document.contains(this.focusOrigin) &&
      !this.hasInertAncestor(this.focusOrigin)
        ? this.focusOrigin
        : document.querySelector<HTMLElement>('#recipe-search, [data-test="recipes-heading"]');
    target?.focus();
  }

  private finishDrawerClose(restoreFocus: boolean): void {
    this.deactivateDrawer(restoreFocus);
    this.drawerClosed.emit();
  }

  private backgroundElements(): HTMLElement[] {
    const host = this.drawer?.nativeElement.closest<HTMLElement>('app-recipe-list-book-management');
    if (!host) return [];
    const background = new Set<HTMLElement>();
    let current: HTMLElement | null = host;
    while (current?.parentElement && current.parentElement !== document.body) {
      for (const sibling of current.parentElement.children) {
        if (sibling !== current && sibling instanceof HTMLElement) background.add(sibling);
      }
      current = current.parentElement;
    }
    if (current?.parentElement === document.body) {
      for (const sibling of document.body.children) {
        if (sibling !== current && sibling instanceof HTMLElement) background.add(sibling);
      }
    }
    return [...background];
  }

  private hasInertAncestor(element: HTMLElement): boolean {
    let current: HTMLElement | null = element;
    while (current) {
      if (current.inert) return true;
      current = current.parentElement;
    }
    return false;
  }
}
