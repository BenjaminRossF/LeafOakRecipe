import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { ToastService } from '@app/core/toast/toast.service';

@Component({
  selector: 'app-toast-outlet',
  templateUrl: './toast-outlet.html',
  host: { 'data-test': 'toast-outlet' },
})
export class ToastOutlet {
  readonly toast = inject(ToastService);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly actionButton = viewChild<ElementRef<HTMLButtonElement>>('actionButton');
  private hadFocus = false;

  constructor() {
    effect(() => {
      const state = this.toast.state();
      if (state?.kind !== 'pending' && this.hadFocus) queueMicrotask(() => this.restoreFocus());
    });
  }

  runAction(): void {
    this.hadFocus = document.activeElement === this.actionButton()?.nativeElement;
    this.toast.runAction();
  }

  dismiss(): void {
    this.toast.dismiss();
    this.restoreFocus();
  }

  private restoreFocus(): void {
    if (!this.hadFocus) return;
    const root: HTMLElement =
      (this.host.nativeElement.closest('app-root') as HTMLElement | null) ??
      (this.host.nativeElement as HTMLElement);
    const target =
      root.querySelector<HTMLElement>('[data-test="restored-recipe-link"]') ??
      root.querySelector<HTMLElement>('[data-test="book-management-control"]') ??
      root.querySelector<HTMLElement>('[data-test="books-heading"]') ??
      root.querySelector<HTMLElement>('[data-test="recipes-heading"]') ??
      root.querySelector<HTMLInputElement>('#recipe-search') ??
      root.querySelector<HTMLElement>('#main-content');
    target?.focus();
    this.hadFocus = false;
  }
}
