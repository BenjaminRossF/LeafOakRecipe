import {
  AfterViewInit,
  Component,
  ElementRef,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { FormField, form, required, submit, validate } from '@angular/forms/signals';
import {
  LucideCakeSlice,
  LucideCookie,
  LucideCroissant,
  LucideGitFork,
  LucideIceCreamBowl,
  LucideMartini,
  LucideSalad,
  LucideSoup,
  LucideUtensils,
  LucideWine,
  LucideX,
} from '@lucide/angular';
import { CreateBook } from '@app/core/models/book';
import { BOOK_COLORS, readableForeground } from '@shared/ui/book-color/book-color';

export type BookModalMode = 'create' | 'edit';
export type BookModalValue = CreateBook;

export const OVERLAY_FOCUSABLE_SELECTOR =
  'a[href], area[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

export const BOOK_ICONS = [
  'Wine',
  'Martini',
  'Utensils',
  'Salad',
  'CakeSlice',
  'Croissant',
  'Soup',
  'GitFork',
  'IceCreamBowl',
  'Cookie',
] as const;

@Component({
  selector: 'app-book-modal',
  imports: [
    FormField,
    LucideWine,
    LucideMartini,
    LucideUtensils,
    LucideSalad,
    LucideCakeSlice,
    LucideCroissant,
    LucideSoup,
    LucideGitFork,
    LucideIceCreamBowl,
    LucideCookie,
    LucideX,
  ],
  host: {
    '(document:keydown.escape)': 'onEscape()',
    '(document:pointerdown)': 'onDocumentPointerDown($event)',
  },
  templateUrl: './book-modal.html',
})
export class BookModal implements OnChanges, AfterViewInit, OnDestroy {
  readonly open = input(true);
  readonly mode = input<BookModalMode>('create');
  readonly initialValue = input<BookModalValue>({
    bookName: '',
    icon: 'Utensils',
    color: '#3F5C45',
  });
  readonly focusOrigin = input<HTMLElement | null>(null);
  readonly focusFallback = input<HTMLElement | null>(null);
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly submitted = output<BookModalValue>();
  readonly cancelled = output<void>();
  readonly deactivated = output<void>();
  @ViewChild('dialog') private dialog?: ElementRef<HTMLElement>;
  @ViewChild('nameInput') private nameInput?: ElementRef<HTMLInputElement>;

  readonly model = signal<BookModalValue>(this.initialValue());
  readonly bookForm = form(this.model, (schema) => {
    required(schema.bookName, { message: 'Book name is required.' });
    validate(schema.bookName, ({ value }) =>
      value().trim().length > 256
        ? { kind: 'maxLength', message: 'Book names can be at most 256 characters.' }
        : undefined,
    );
    required(schema.icon, { message: 'Choose an icon.' });
    required(schema.color, { message: 'Choose a color.' });
  });
  readonly icons = BOOK_ICONS;
  readonly colors = BOOK_COLORS;
  readonly foreground = computed(() => readableForeground(this.model().color));
  private previouslyFocused: HTMLElement | null = null;
  private bodyOverflow = '';
  private bodyTabIndex: string | null = null;
  private previousInert = new Map<HTMLElement, boolean>();
  private active = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['initialValue'] && !this.busy() && !this.active)
      this.model.set({ ...this.initialValue() });
    if (changes['focusOrigin'] && this.active) this.previouslyFocused = this.focusOrigin();
    if (changes['open'] && this.open()) queueMicrotask(() => this.activate());
    if (changes['open'] && !this.open()) this.deactivate(true);
  }

  ngAfterViewInit(): void {
    if (this.open()) this.activate();
  }

  ngOnDestroy(): void {
    this.deactivate(true);
  }

  onSubmit(): void {
    void submit(this.bookForm, async () => {
      const value = this.model();
      const bookName = value.bookName.trim();
      if (!bookName || bookName.length > 256) return;
      this.submitted.emit({ ...value, bookName, color: value.color.toUpperCase() });
    });
  }

  onEscape(event?: KeyboardEvent): void {
    if (!this.open()) return;
    event?.preventDefault();
    event?.stopImmediatePropagation();
    this.cancelled.emit();
  }

  onDocumentPointerDown(event: PointerEvent): void {
    if (!this.open() || !this.dialog || this.dialog.nativeElement.contains(event.target as Node))
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.cancelled.emit();
  }

  onDialogKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || !this.dialog) return;
    const focusable = [
      ...this.dialog.nativeElement.querySelectorAll<HTMLElement>(OVERLAY_FOCUSABLE_SELECTOR),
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

  setCustomColor(event: Event): void {
    this.model.update((value) => ({
      ...value,
      color: (event.target as HTMLInputElement).value.toUpperCase(),
    }));
  }

  iconLabel(icon: string): string {
    return icon.replace(/([A-Z])/g, ' $1').trim();
  }

  private activate(): void {
    if (!this.open() || !this.dialog || this.active) return;
    this.active = true;
    this.previouslyFocused =
      this.focusOrigin() ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    this.bodyOverflow = document.body.style.overflow;
    this.bodyTabIndex = document.body.getAttribute('tabindex');
    document.body.style.overflow = 'hidden';
    for (const element of this.backgroundElements()) {
      this.previousInert.set(element, element.inert);
      element.inert = true;
    }
    queueMicrotask(() => this.nameInput?.nativeElement.focus());
  }

  private deactivate(restoreFocus = false): void {
    if (!this.active) return;
    this.active = false;
    document.body.style.overflow = this.bodyOverflow;
    for (const [element, inert] of this.previousInert) element.inert = inert;
    this.previousInert.clear();
    const origin =
      this.previouslyFocused &&
      document.contains(this.previouslyFocused) &&
      !this.hasInertAncestor(this.previouslyFocused)
        ? this.previouslyFocused
        : null;
    const fallback = this.focusFallback();
    if (restoreFocus) {
      if (!origin && fallback && this.hasInertAncestor(fallback)) {
        this.deactivated.emit();
        return;
      }
      const target =
        origin ??
        fallback ??
        document.querySelector<HTMLElement>('main, h1, [data-test="recipes-heading"]') ??
        document.body;
      if (target === document.body && !document.body.hasAttribute('tabindex')) {
        document.body.setAttribute('tabindex', '-1');
      }
      target.focus();
      if (this.bodyTabIndex === null) document.body.removeAttribute('tabindex');
      else document.body.setAttribute('tabindex', this.bodyTabIndex);
    }
    this.deactivated.emit();
  }

  private elementHost(): HTMLElement | null {
    return (
      this.dialog?.nativeElement.closest('app-book-modal') ??
      this.dialog?.nativeElement.closest('[data-test="book-modal-backdrop"]')?.parentElement ??
      null
    );
  }

  private hasInertAncestor(element: HTMLElement): boolean {
    let current: HTMLElement | null = element;
    while (current) {
      if (current.inert) return true;
      current = current.parentElement;
    }
    return false;
  }

  private backgroundElements(): HTMLElement[] {
    const host = this.elementHost();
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
}
