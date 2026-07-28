import { InjectionToken } from '@angular/core';
import { User } from '@app/core/models/user';

export interface UserApi {
  createUser(name: string, email: string, abortSignal?: AbortSignal): Promise<User>;
  getUserById(id: string, abortSignal?: AbortSignal): Promise<User | undefined>;
}

export const USER_API = new InjectionToken<UserApi>('USER_API');
