import { Component, ElementRef, OnDestroy, ViewChild, input, output, signal } from '@angular/core';
import {
  LucideBookOpen,
  LucideChevronDown,
  LucideLoaderCircle,
  LucidePlus,
  LucideRotateCcw,
  LucideX,
} from '@lucide/angular';
import { Book } from '@app/core/models/book';

@Component({
  selector: 'app-book-picker',
  imports: [
    LucideBookOpen,
    LucideChevronDown,
    LucideLoaderCircle,
    LucidePlus,
    LucideRotateCcw,
    LucideX,
  ],
  host: {
    '(document:keydown.escape)': 'onEscape()',
    '(document:pointerdown)': 'onDocumentPointerDown($event)',
    '(document:scroll)': 'close()',
  },
  templateUrl: './book-picker.html',
})
export class BookPicker implements OnDestroy {
  readonly books = input<readonly Book[]>([]);
  readonly attachedIds = input<ReadonlySet<string>>(new Set());
  readonly isLoading = input(false);
  readonly hasMore = input(false);
  readonly error = input<string | null>(null);
  readonly pendingIds = input<ReadonlySet<string>>(new Set());
  readonly itemErrors = input<Readonly<Record<string, string>>>({});
  readonly label = input('Books');
  readonly attach = output<string>();
  readonly detach = output<string>();
  readonly loadMore = output<void>();
  readonly retry = output<void>();
  readonly createIntent = output<void>();
  readonly expanded = signal(false);
  @ViewChild('panel') private panel?: ElementRef<HTMLElement>;
  @ViewChild('trigger') private trigger?: ElementRef<HTMLButtonElement>;
  private previouslyFocused: HTMLElement | null = null;

  toggle(): void {
    if (this.expanded()) this.close();
    else {
      this.previouslyFocused =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.expanded.set(true);
      queueMicrotask(() =>
        this.panel?.nativeElement.querySelector<HTMLElement>('input, button')?.focus(),
      );
    }
  }

  close(): void {
    if (!this.expanded()) return;
    this.expanded.set(false);
    const fallback =
      this.previouslyFocused && document.contains(this.previouslyFocused)
        ? this.previouslyFocused
        : this.trigger?.nativeElement;
    fallback?.focus();
  }

  onEscape(): void {
    if (this.expanded()) this.close();
  }

  onDocumentPointerDown(event: PointerEvent): void {
    const target = event.target as Node;
    if (
      this.expanded() &&
      !this.panel?.nativeElement.contains(target) &&
      !this.trigger?.nativeElement.contains(target)
    )
      this.close();
  }

  toggleBook(book: Book, checked: boolean): void {
    checked ? this.attach.emit(book.id) : this.detach.emit(book.id);
  }

  isAttached(id: string): boolean {
    return this.attachedIds().has(id);
  }

  isPending(id: string): boolean {
    return this.pendingIds().has(id);
  }

  ngOnDestroy(): void {
    this.expanded.set(false);
    const fallback =
      this.previouslyFocused && document.contains(this.previouslyFocused)
        ? this.previouslyFocused
        : document.querySelector<HTMLElement>('main, h1');
    fallback?.focus();
  }
}
