import {
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  LucideBookOpen,
  LucideChevronDown,
  LucideLoaderCircle,
  LucidePlus,
  LucideRotateCcw,
  LucideX,
} from '@lucide/angular';
import { Book } from '@app/core/models/book';

let pickerInstance = 0;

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
  readonly panelId = `book-picker-panel-${++pickerInstance}`;
  readonly panelPosition = signal<{ top: number; left: number } | null>(null);
  @ViewChild('panel') private panel?: ElementRef<HTMLElement>;
  @ViewChild('trigger') private trigger?: ElementRef<HTMLButtonElement>;
  private readonly host = inject(ElementRef<HTMLElement>);
  private previouslyFocused: HTMLElement | null = null;
  private focusOwned = false;
  private destroyed = false;

  private focusFirstControl(): void {
    const panel = document.getElementById(this.panelId);
    const selector = this.books().length
      ? 'input[type="checkbox"]'
      : '[data-test="book-picker-create"]';
    panel?.querySelector<HTMLElement>(selector)?.focus();
  }

  private positionPanel(): void {
    const trigger = this.trigger?.nativeElement;
    const panel = this.panel?.nativeElement;
    if (!trigger || !panel) return;

    const margin = 8;
    const triggerRect = trigger.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const panelWidth = panelRect.width || Math.min(352, window.innerWidth - margin * 2);
    const panelHeight = panelRect.height;
    const left = Math.max(
      margin,
      Math.min(triggerRect.left, window.innerWidth - panelWidth - margin),
    );
    const below = triggerRect.bottom + margin;
    const above = triggerRect.top - panelHeight - margin;
    const top =
      below + panelHeight <= window.innerHeight - margin || above < margin ? below : above;

    this.panelPosition.set({
      top: Math.max(margin, Math.min(top, window.innerHeight - panelHeight - margin)),
      left,
    });
  }

  toggle(): void {
    if (this.expanded()) this.close();
    else {
      this.previouslyFocused =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.focusOwned = true;
      this.expanded.set(true);
      setTimeout(() => {
        if (this.destroyed) return;
        this.positionPanel();
        this.focusFirstControl();
      });
    }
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
    this.destroyed = true;
    const activeElement = document.activeElement;
    const focusIsInPicker =
      activeElement instanceof HTMLElement &&
      (this.trigger?.nativeElement.contains(activeElement) ||
        this.panel?.nativeElement.contains(activeElement));
    const ownsFocus = this.expanded() && this.focusOwned && focusIsInPicker;
    this.expanded.set(false);
    this.focusOwned = false;
    if (!ownsFocus) return;

    const fallback =
      this.previouslyFocused &&
      document.activeElement !== this.previouslyFocused &&
      !this.host.nativeElement.contains(this.previouslyFocused) &&
      document.contains(this.previouslyFocused)
        ? this.previouslyFocused
        : ([...document.querySelectorAll<HTMLElement>('h1, main')]
            .reverse()
            .find((element) => element.tabIndex >= -1) ?? null);
    fallback?.focus();
  }
}
