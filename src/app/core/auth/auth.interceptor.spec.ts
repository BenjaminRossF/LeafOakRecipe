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
