import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot } from '@angular/router';
import { USER_API } from '@app/core/api/user-api';
import { User } from '@app/core/models/user';
import { userResolver } from './user.resolver';

describe('userResolver', () => {
  it('returns undefined when param is absent', async () => {
    const route = { paramMap: new Map() } as unknown as ActivatedRouteSnapshot;
    TestBed.configureTestingModule({
      providers: [{ provide: USER_API, useValue: { getUserById: async () => undefined } }],
    });
    const result: User | undefined = await TestBed.runInInjectionContext(
      () => userResolver(route, {} as any) as Promise<User | undefined>,
    );
    expect(result).toBeUndefined();
  });

  it('calls API when id param is present', async () => {
    const getUserById = async (id: string): Promise<User> => ({
      id,
      name: 'Alice',
      email: 'a@b.com',
    });
    const route = { paramMap: new Map([['id', 'u1']]) } as unknown as ActivatedRouteSnapshot;
    TestBed.configureTestingModule({
      providers: [{ provide: USER_API, useValue: { getUserById } }],
    });
    const result: User | undefined = await TestBed.runInInjectionContext(
      () => userResolver(route, {} as any) as Promise<User | undefined>,
    );
    expect(result?.name).toBe('Alice');
  });
});
