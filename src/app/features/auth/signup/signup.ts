import { Component, inject, signal, effect } from '@angular/core';
import { Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { FormField, form, required } from '@angular/forms/signals';
import { USER_API } from '@app/core/api/user-api';
import { AuthService } from '@app/core/auth/auth.service';
import { ApiErrorResponse } from '@app/core/api/api-error';

@Component({
  selector: 'app-signup',
  imports: [FormField],
  templateUrl: './signup.html',
})
export default class Signup {
  private readonly api = inject(USER_API);
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly title = inject(Title);

  readonly model = signal({ name: '', email: '' });
  readonly signupForm = form(this.model, (path) => {
    required(path.name);
    required(path.email);
  });

  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);

  constructor() {
    this.title.setTitle('Sign up · LeafOak');
    effect(() => {
      if (this.auth.isAuthenticated() && !this.auth.isLoading()) {
        this.router.navigate(['/recipes']);
      }
    });
  }

  async onSubmit(): Promise<void> {
    if (this.submitting()) return;
    this.error.set(null);
    this.submitting.set(true);
    try {
      await this.api.createUser(
        this.model().name.trim(),
        this.model().email.trim(),
      );
      await this.router.navigate(['/recipes']);
    } catch (err) {
      this.error.set(
        err instanceof ApiErrorResponse ? err.body.error : 'Something went wrong. Please try again.',
      );
    } finally {
      this.submitting.set(false);
    }
  }
}
