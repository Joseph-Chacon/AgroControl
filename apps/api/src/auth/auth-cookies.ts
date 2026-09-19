import type { CookieOptions, Request, Response } from 'express';

export const ACCESS_COOKIE = 'agrocontrol_access_token';
export const REFRESH_COOKIE = 'agrocontrol_refresh_token';

function options(maxAge: number): CookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/v1',
    maxAge,
  };
}

export function setSessionCookies(response: Response, accessToken: string, refreshToken: string): void {
  response.cookie(ACCESS_COOKIE, accessToken, options(15 * 60 * 1_000));
  response.cookie(REFRESH_COOKIE, refreshToken, options(7 * 24 * 60 * 60 * 1_000));
}

export function clearSessionCookies(response: Response): void {
  response.clearCookie(ACCESS_COOKIE, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/v1' });
  response.clearCookie(REFRESH_COOKIE, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/v1' });
}

export function readCookie(request: Request, name: string): string | undefined {
  const prefix = `${name}=`;
  return request.headers.cookie
    ?.split(';')
    .map((value) => value.trim())
    .find((value) => value.startsWith(prefix))
    ?.slice(prefix.length);
}
