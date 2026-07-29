import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthControls } from '@shared/ui/auth-controls/auth-controls';
import { AuthService } from '@app/core/auth/auth.service';

@Component({
  selector: 'app-header',
  imports: [RouterLink, RouterLinkActive, AuthControls],
  templateUrl: './header.html',
})
export class Header {
  readonly auth = inject(AuthService);
}
