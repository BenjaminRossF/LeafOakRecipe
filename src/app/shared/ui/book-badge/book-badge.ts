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

function readableForeground(color: string): string {
  const hex = color.replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(hex)) return '#000000';
  const channels = [0, 2, 4].map(
    (offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255,
  );
  const linearChannels = channels.map((channel) => {
    const linear = channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    return linear;
  });
  const luminance =
    0.2126 * linearChannels[0] + 0.7152 * linearChannels[1] + 0.0722 * linearChannels[2];
  const contrast = (foreground: string): number => {
    const foregroundHex = foreground.slice(1);
    const foregroundChannels = [0, 2, 4].map(
      (offset) => Number.parseInt(foregroundHex.slice(offset, offset + 2), 16) / 255,
    );
    const foregroundLinear = foregroundChannels.map((channel) =>
      channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    );
    const foregroundLuminance =
      0.2126 * foregroundLinear[0] + 0.7152 * foregroundLinear[1] + 0.0722 * foregroundLinear[2];
    const lighter = Math.max(luminance, foregroundLuminance);
    const darker = Math.min(luminance, foregroundLuminance);
    return (lighter + 0.05) / (darker + 0.05);
  };
  return contrast('#000000') >= contrast('#FFFFFF') ? '#000000' : '#FFFFFF';
}
