import { ApplicationConfig } from '@angular/core';
import { HttpContextToken, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpInterceptorFn } from '@angular/common/http';
import { HttpErrorResponse } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';

export const SUPPRESS_ERROR_ALERT = new HttpContextToken<boolean>(() => false);

const actorInterceptor: HttpInterceptorFn = (request, next) => {
  const actorId = sessionStorage.getItem('agrocontrol_user_id');
  const authenticatedRequest = actorId ? request.clone({ setHeaders: { 'x-agrocontrol-actor': actorId } }) : request;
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
