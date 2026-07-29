import { Component, input } from '@angular/core';
import { User } from '@app/core/models/user';

@Component({
  selector: 'app-user-badge',
  templateUrl: './user-badge.html',
})
export class UserBadge {
  readonly user = input<User | undefined>();
  readonly isLoading = input(false);
}
