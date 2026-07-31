import { Component, inject } from '@angular/core';
import { AuthService } from '@app/core/auth/auth.service';

@Component({
  selector: 'app-auth-controls',
  templateUrl: './auth-controls.html',
})
export class AuthControls {
  readonly auth = inject(AuthService);
}
