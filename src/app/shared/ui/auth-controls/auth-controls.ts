import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '@app/core/auth/auth.service';

@Component({
  selector: 'app-auth-controls',
  imports: [RouterLink],
  templateUrl: './auth-controls.html',
})
export class AuthControls {
  readonly auth = inject(AuthService);
}
