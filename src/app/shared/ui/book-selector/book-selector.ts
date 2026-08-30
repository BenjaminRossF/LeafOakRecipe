import {
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  LucideCakeSlice,
  LucideBookOpen,
  LucideCheck,
  LucideChevronDown,
  LucideCookie,
  LucideCroissant,
  LucideGitFork,
  LucideIceCreamBowl,
  LucideLoaderCircle,
  LucideMartini,
  LucidePlus,
  LucideRotateCcw,
  LucideSalad,
  LucideSoup,
  LucideUtensils,
  LucideWine,
  LucideX,
} from '@lucide/angular';
import { Book } from '@app/core/models/book';
import { readableForeground } from '@shared/ui/book-color/book-color';

export type BookFilterState = 'none' | 'resolving' | 'active' | 'pending' | 'unavailable';

let selectorInstance = 0;

@Component({
  selector: 'app-book-selector',
  imports: [
    LucideBookOpen,
    LucideCakeSlice,
    LucideCheck,
    LucideChevronDown,
    LucideCookie,
    LucideCroissant,
    LucideGitFork,
    LucideIceCreamBowl,
    LucideLoaderCircle,
    LucideMartini,
    LucidePlus,
    LucideRotateCcw,
    LucideSalad,
    LucideSoup,
    LucideUtensils,
    LucideWine,
    LucideX,
  ],
  templateUrl: './book-selector.html',
})
export class BookSelector implements OnDestroy {
  readonly books = input<readonly Book[]>([]);
  readonly selectedBook = input<Book | null>(null);
  readonly isLoading = input(false);
  readonly hasMore = input(false);
  readonly error = input<string | null>(null);
  readonly filterState = input<BookFilterState>('none');
  readonly bookSelected = output<string | null>();
  readonly loadMore = output<void>();
  readonly retry = output<void>();
  readonly newBook = output<void>();
  readonly manageBooks = output<void>();

  readonly expanded = signal(false);
  readonly panelId = `book-selector-panel-${++selectorInstance}`;
  readonly panelPosition = signal({ top: 8, left: 8 });
  readonly selectedLabel = computed(() => {
    if (this.filterState() === 'unavailable') return 'Unavailable book';
    return this.selectedBook()?.bookName ?? 'All books';
  });

  readonly allBooksSelected = computed(
    () => this.selectedBook() === null && this.filterState() === 'none',
  );

  @ViewChild('trigger') private trigger?: ElementRef<HTMLButtonElement>;
  @ViewChild('panel') private panel?: ElementRef<HTMLElement>;
  private readonly host = inject(ElementRef<HTMLElement>);
  private previouslyFocused: HTMLElement | null = null;
  private focusOwned = false;
  private destroyed = false;
  private readonly onResize = () => this.positionPanel();
  private readonly onScroll = () => this.positionPanel();

  constructor() {
    document.addEventListener('keydown', this.onDocumentKeydown);
    document.addEventListener('pointerdown', this.onDocumentPointerdown);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('scroll', this.onScroll, true);
  }

  toggle(): void {
    if (this.expanded()) {
      this.close();
      return;
    }
    this.previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.focusOwned = true;
    this.expanded.set(true);
    setTimeout(() => {
      if (this.destroyed) return;
      this.positionPanel();
      this.panel?.nativeElement.querySelector<HTMLElement>('button')?.focus();
    });
  }

  close(): void {
    if (!this.expanded()) return;
    this.expanded.set(false);
    this.focusOwned = false;
    const fallback =
      this.previouslyFocused && document.contains(this.previouslyFocused)
        ? this.previouslyFocused
        : this.trigger?.nativeElement;
    fallback?.focus();
  }

  selectBook(id: string | null): void {
    this.bookSelected.emit(id);
    this.close();
  }

  clearFilter(): void {
    this.selectBook(null);
  }

  foreground(book: Book): '#000000' | '#FFFFFF' {
    return readableForeground(book.color);
  }

  isSelected(book: Book): boolean {
    return this.selectedBook()?.id === book.id;
  }

  onNewBook(): void {
    this.close();
    this.newBook.emit();
  }

  onManageBooks(): void {
    this.close();
    this.manageBooks.emit();
  }

  activateOnKey(event: KeyboardEvent): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).click();
  }

  private positionPanel(): void {
    const trigger = this.trigger?.nativeElement;
    const panel = this.panel?.nativeElement;
    if (!trigger || !panel || !this.expanded()) return;
    const margin = 8;
    const triggerRect = trigger.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const width = panelRect.width || Math.min(352, window.innerWidth - margin * 2);
    const height = panelRect.height;
    const left = Math.max(margin, Math.min(triggerRect.left, window.innerWidth - width - margin));
    const below = triggerRect.bottom + margin;
    const above = triggerRect.top - height - margin;
    const top = below + height <= window.innerHeight - margin || above < margin ? below : above;
    this.panelPosition.set({
      left,
      top: Math.max(margin, Math.min(top, window.innerHeight - height - margin)),
    });
  }

  private readonly onDocumentKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && this.expanded()) this.close();
  };

  private readonly onDocumentPointerdown = (event: PointerEvent): void => {
    const target = event.target as Node;
    if (
      this.expanded() &&
      !this.panel?.nativeElement.contains(target) &&
      !this.trigger?.nativeElement.contains(target)
    ) {
      this.close();
    }
  };

  ngOnDestroy(): void {
    this.destroyed = true;
    const activeElement = document.activeElement;
    const focusIsInSelector =
      activeElement instanceof HTMLElement &&
      (this.trigger?.nativeElement.contains(activeElement) ||
        this.panel?.nativeElement.contains(activeElement));
    const ownsFocus = this.expanded() && this.focusOwned && focusIsInSelector;
    document.removeEventListener('keydown', this.onDocumentKeydown);
    document.removeEventListener('pointerdown', this.onDocumentPointerdown);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('scroll', this.onScroll, true);
    this.expanded.set(false);
    this.focusOwned = false;
    if (!ownsFocus) return;

    const fallback =
      this.previouslyFocused &&
      !this.host.nativeElement.contains(this.previouslyFocused) &&
      document.contains(this.previouslyFocused)
        ? this.previouslyFocused
        : ([...document.querySelectorAll<HTMLElement>('h1, main')]
            .reverse()
            .find((element) => element.tabIndex >= -1) ?? null);
    fallback?.focus();
  }
}
