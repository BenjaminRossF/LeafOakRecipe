import { HttpInterceptorFn } from '@angular/common/http';
import { environment } from '@environments/environment';

export const devUserInterceptor: HttpInterceptorFn = (req, next) => {
  if (environment.production) return next(req);
  if (!req.url.startsWith(environment.apiUrl)) return next(req);

  const devUserId = localStorage.getItem('devUserId') || 'local-test-user';
  return next(req.clone({ setHeaders: { 'X-Dev-UserId': devUserId } }));
};
