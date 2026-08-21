import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthControls } from '@shared/ui/auth-controls/auth-controls';

@Component({
  selector: 'app-header',
  imports: [RouterLink, AuthControls],
  templateUrl: './header.html',
})
export class Header {}
