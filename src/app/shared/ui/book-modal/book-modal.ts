import {
  AfterViewInit,
  Component,
  ElementRef,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild,
  input,
  output,
  signal,
} from '@angular/core';
import { FormField, form, maxLength, required, submit } from '@angular/forms/signals';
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
} from '@lucide/angular';
import { CreateBook, Book } from '@app/core/models/book';

export type BookModalMode = 'create' | 'edit';
export type BookModalValue = CreateBook;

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

export const BOOK_COLORS = [
  ['Cream', '#FAF8F5'],
  ['Cream deep', '#F0EBE3'],
  ['Ink', '#2C2416'],
  ['Ink muted', '#5C5346'],
  ['Moss', '#3F5C45'],
  ['Moss deep', '#2A3D30'],
  ['Sage', '#A8B5A0'],
  ['Leaf', '#5B8A62'],
  ['Danger', '#8B3A2F'],
  ['Surface', '#FFFCF8'],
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
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly submitted = output<BookModalValue>();
  readonly cancelled = output<void>();
  @ViewChild('dialog') private dialog?: ElementRef<HTMLElement>;
  @ViewChild('nameInput') private nameInput?: ElementRef<HTMLInputElement>;

  readonly model = signal<BookModalValue>(this.initialValue());
  readonly bookForm = form(this.model, (schema) => {
    required(schema.bookName, { message: 'Book name is required.' });
    maxLength(schema.bookName, 256, { message: 'Book names can be at most 256 characters.' });
    required(schema.icon, { message: 'Choose an icon.' });
    required(schema.color, { message: 'Choose a color.' });
  });
  readonly icons = BOOK_ICONS;
  readonly colors = BOOK_COLORS;
  private previouslyFocused: HTMLElement | null = null;
  private bodyOverflow = '';
  private previousInert: Array<[HTMLElement, boolean]> = [];

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['initialValue'] && !this.busy()) this.model.set({ ...this.initialValue() });
    if (changes['open'] && this.open()) queueMicrotask(() => this.activate());
    if (changes['open'] && !this.open()) this.deactivate();
  }

  ngAfterViewInit(): void {
    if (this.open()) this.activate();
  }

  ngOnDestroy(): void {
    this.deactivate();
  }

  onSubmit(): void {
    void submit(this.bookForm, async () => {
      this.submitted.emit({ ...this.model(), color: this.model().color.toUpperCase() });
    });
  }

  onEscape(): void {
    if (this.open()) this.cancelled.emit();
  }

  onDocumentPointerDown(event: PointerEvent): void {
    if (!this.open() || !this.dialog || this.dialog.nativeElement.contains(event.target as Node))
      return;
    this.cancelled.emit();
  }

  onDialogKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || !this.dialog) return;
    const focusable = [
      ...this.dialog.nativeElement.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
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
    if (!this.open() || !this.dialog) return;
    this.previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const host = this.elementHost();
    this.previousInert = [...(host?.parentElement?.children ?? [])]
      .filter((child): child is HTMLElement => child !== host)
      .map((child) => [child, child.inert]);
    for (const [child] of this.previousInert) child.inert = true;
    queueMicrotask(() => this.nameInput?.nativeElement.focus());
  }

  private deactivate(): void {
    document.body.style.overflow = this.bodyOverflow;
    for (const [child, inert] of this.previousInert) child.inert = inert;
    this.previousInert = [];
    const fallback =
      this.previouslyFocused && document.contains(this.previouslyFocused)
        ? this.previouslyFocused
        : document.querySelector<HTMLElement>('main, h1, [data-test="recipes-heading"]');
    if (!this.open()) (fallback ?? document.body).focus?.();
  }

  private elementHost(): HTMLElement | null {
    return this.dialog?.nativeElement.closest('app-book-modal') ?? null;
  }
}
