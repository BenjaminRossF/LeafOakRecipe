import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors, HttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { devUserInterceptor } from './dev-user.interceptor';
import { environment } from '@environments/environment';

describe('devUserInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([devUserInterceptor])),
        provideHttpClientTesting(),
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
    expect(req.request.headers.has('X-Dev-UserId')).toBe(false);
    req.flush({});
  });
});
