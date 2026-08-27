import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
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
import { Book } from '@app/core/models/book';
import { readableForeground } from '@shared/ui/book-color/book-color';

@Component({
  selector: 'app-book-badge',
  imports: [
    RouterLink,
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
  templateUrl: './book-badge.html',
})
export class BookBadge {
  readonly book = input.required<Book>();
  readonly foreground = computed(() => readableForeground(this.book().color));
}
