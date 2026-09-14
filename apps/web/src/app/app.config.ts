import { ApplicationConfig } from '@angular/core';
import { HttpContextToken, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpInterceptorFn } from '@angular/common/http';
import { HttpErrorResponse } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';

export const SUPPRESS_ERROR_ALERT = new HttpContextToken<boolean>(() => false);

/**
 * Keep API calls on the same origin as the Angular application. In development,
 * proxy.conf.json forwards this path to NestJS; in Cloudflare Tunnel, the tunnel
 * routes this path to the API service.
 */
export const API_BASE_URL = '/api/v1';

const LEGACY_LOCAL_API_BASE_URL = 'http://localhost:3000/api/v1';

function resolveApiUrl(url: string): string {
  if (url === LEGACY_LOCAL_API_BASE_URL) return API_BASE_URL;
  if (url.startsWith(`${LEGACY_LOCAL_API_BASE_URL}/`)) {
    return `${API_BASE_URL}${url.slice(LEGACY_LOCAL_API_BASE_URL.length)}`;
  }
  return url;
}

const actorInterceptor: HttpInterceptorFn = (request, next) => {
  const actorId = sessionStorage.getItem('agrocontrol_user_id');
  const url = resolveApiUrl(request.url);
  const authenticatedRequest =
    actorId || url !== request.url
      ? request.clone({
          url,
          ...(actorId ? { setHeaders: { 'x-agrocontrol-actor': actorId } } : {}),
        })
      : request;
  return next(authenticatedRequest).pipe(
    catchError((error: HttpErrorResponse) => {
      const message = Array.isArray(error.error?.message) ? error.error.message.join('\n') : error.error?.message;
      const isHandledInventoryShortage = request.context.get(SUPPRESS_ERROR_ALERT) && Boolean(error.error?.insufficientInventory);
      if (!isHandledInventoryShortage) {
        window.alert(message || 'No fue posible completar la operación. Revise los datos e intente nuevamente.');
      }
      return throwError(() => error);
    }),
  );
};

export const appConfig: ApplicationConfig = {
  providers: [provideHttpClient(withInterceptors([actorInterceptor]))],
};
