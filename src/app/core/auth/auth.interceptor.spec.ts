import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors, HttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from './auth.service';
import { authInterceptor } from './auth.interceptor';
import { environment } from '@environments/environment';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { getCachedToken: () => null },
        },
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('does not attach header for non-API URLs', () => {
    http.get('/assets/data.json').subscribe();
    const req = httpMock.expectOne('/assets/data.json');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('does not touch AuthService for non-API URLs (guard before inject)', () => {
    // Regression: the OIDC token exchange posts to the Cognito endpoint, which is
    // not the API URL. The interceptor must short-circuit BEFORE injecting
    // AuthService, otherwise checkAuth() re-enters itself and throws NG0200.
    const authMock = TestBed.inject(AuthService) as { getCachedToken: () => string | null };
    const getCachedTokenSpy = vi.spyOn(authMock, 'getCachedToken');

    http.get('/assets/data.json').subscribe();
    const req = httpMock.expectOne('/assets/data.json');
    expect(getCachedTokenSpy).not.toHaveBeenCalled();
    req.flush({});
  });

  it('attaches Bearer token for API URLs when token exists', () => {
    const authMock = TestBed.inject(AuthService) as any;
    authMock.getCachedToken = () => 'test-token';

    http.get(`${environment.apiUrl}/recipes`).subscribe();
    const req = httpMock.expectOne(`${environment.apiUrl}/recipes`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer test-token');
    req.flush({});
  });

  it('does not attach header when token is null', () => {
    http.get(`${environment.apiUrl}/recipes`).subscribe();
    const req = httpMock.expectOne(`${environment.apiUrl}/recipes`);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });
});
