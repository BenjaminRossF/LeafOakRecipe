import { inject } from '@angular/core';
import { ResolveFn } from '@angular/router';
import { User } from '@app/core/models/user';
import { USER_API } from '@app/core/api/user-api';

export const userResolver: ResolveFn<User | undefined> = (route) => {
  const api = inject(USER_API);
  const id = route.paramMap.get('id');
  if (!id) return undefined;
  return api.getUserById(id);
};
