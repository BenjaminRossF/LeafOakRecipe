import { Component, input, output } from '@angular/core';
import { Book } from '@app/core/models/book';

@Component({
  selector: 'app-book-filter-chip',
  templateUrl: './book-filter-chip.html',
})
export class BookFilterChip {
  readonly book = input.required<Book>();
  readonly selected = input(false);
  readonly testId = input<string | null>(null);
  readonly toggled = output<boolean>();
}
