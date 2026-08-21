import { Component, ElementRef, effect, inject, signal, viewChild } from '@angular/core';
import { AuthService } from '@app/core/auth/auth.service';
import { LucideChevronDown, LucideLogIn, LucideLogOut, LucideUser } from '@lucide/angular';

@Component({
  selector: 'app-auth-controls',
  imports: [LucideChevronDown, LucideLogIn, LucideLogOut, LucideUser],
  templateUrl: './auth-controls.html',
  host: {
    '(document:pointerdown)': 'onDocumentPointerDown($event)',
  },
})
export class AuthControls {
  readonly auth = inject(AuthService);
  readonly accountOpen = signal(false);
  readonly accountTrigger = viewChild<ElementRef<HTMLButtonElement>>('accountTrigger');
  readonly accountPanel = viewChild<ElementRef<HTMLElement>>('accountPanel');

  constructor() {
    effect(() => {
      if (!this.auth.isAuthenticated() && this.accountOpen()) {
        this.closeAccount();
      }
    });
  }

  toggleAccount(): void {
    this.accountOpen.update((open) => !open);
  }

  onDocumentPointerDown(event: PointerEvent): void {
    const target = event.target;
    if (
      !this.accountOpen() ||
      !(target instanceof Node) ||
      this.accountTrigger()?.nativeElement.contains(target) ||
      this.accountPanel()?.nativeElement.contains(target)
    ) {
      return;
    }

    this.accountOpen.set(false);
  }

  closeAccount(event?: Event): void {
    event?.preventDefault();
    this.accountOpen.set(false);
    this.accountTrigger()?.nativeElement.focus();
  }
}
