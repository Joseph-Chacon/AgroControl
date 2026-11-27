import { ApplicationConfig, inject } from '@angular/core';
import { HttpBackend, HttpClient, HttpContextToken, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpInterceptorFn } from '@angular/common/http';
import { HttpErrorResponse } from '@angular/common/http';
import { catchError, finalize, Observable, shareReplay, switchMap, throwError } from 'rxjs';

export const SUPPRESS_ERROR_ALERT = new HttpContextToken<boolean>(() => false);
export const SESSION_EXPIRED_EVENT = 'agrocontrol-session-expired';

/**
 * Keep API calls on the same origin as the Angular application. In development,
 * proxy.conf.json forwards this path to NestJS; in Cloudflare Tunnel, the tunnel
 * routes this path to the API service.
 */
export const API_BASE_URL = '/api/v1';

let refreshInFlight: Observable<unknown> | undefined;

function clearSession(): void {
  sessionStorage.removeItem('agrocontrol_user_id');
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
}

const authInterceptor: HttpInterceptorFn = (request, next) => {
  const authenticatedRequest = request.clone({ withCredentials: true });
  return next(authenticatedRequest).pipe(
    catchError((error: HttpErrorResponse) => {
      const isRefreshRequest = request.url.endsWith('/auth/refresh');
      if (error.status === 401 && !isRefreshRequest) {
        const rawHttp = new HttpClient(inject(HttpBackend));
        refreshInFlight ??= rawHttp
          .post('/api/v1/auth/refresh', {}, { withCredentials: true })
          .pipe(
            finalize(() => (refreshInFlight = undefined)),
            shareReplay({ bufferSize: 1, refCount: false }),
          );
        return refreshInFlight.pipe(
          switchMap(() => {
            return next(request.clone({ withCredentials: true }));
          }),
          catchError((refreshError) => {
            clearSession();
            return throwError(() => refreshError);
          }),
        );
      }
      const message = Array.isArray(error.error?.message) ? error.error.message.join('\n') : error.error?.message;
      if (!request.context.get(SUPPRESS_ERROR_ALERT)) {
        window.alert(message || 'No fue posible completar la operación. Revise los datos e intente nuevamente.');
      }
      return throwError(() => error);
    }),
  );
};

export const appConfig: ApplicationConfig = {
  providers: [provideHttpClient(withInterceptors([authInterceptor]))],
};
