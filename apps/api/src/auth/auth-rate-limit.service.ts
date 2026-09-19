import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';

type AttemptState = {
  windowStartedAt: number;
  attempts: number;
  failures: number;
  blockedUntil: number;
};

export type AuthAttempt = {
  ipKey: string;
  accountKey: string;
  accountFingerprint: string;
};

@Injectable()
export class AuthRateLimitService {
  private readonly logger = new Logger(AuthRateLimitService.name);
  private readonly states = new Map<string, AttemptState>();
  private readonly windowMs = 15 * 60 * 1000;
  private readonly maxAttemptsPerIp = 20;
  private readonly maxAttemptsPerAccount = 10;
  private readonly failuresBeforeBlock = 5;
  private readonly baseBlockMs = 30 * 1000;
  private readonly maxBlockMs = 30 * 60 * 1000;

  begin(ipAddress: string | undefined, email: string, scope: 'login' | 'bootstrap'): AuthAttempt {
    const now = Date.now();
    this.removeExpired(now);
    const normalizedEmail = email.trim().toLowerCase();
    const accountFingerprint = createHash('sha256').update(`${scope}:${normalizedEmail}`).digest('hex');
    const attempt = {
      ipKey: `ip:${ipAddress || 'unknown'}`,
      accountKey: `account:${scope}:${accountFingerprint}`,
      accountFingerprint: accountFingerprint.slice(0, 12),
    };

    const ipState = this.checkAndRecordAttempt(attempt.ipKey, this.maxAttemptsPerIp, now);
    const accountState = this.checkAndRecordAttempt(attempt.accountKey, this.maxAttemptsPerAccount, now);
    const retryAfterMs = Math.max(ipState.blockedUntil - now, accountState.blockedUntil - now);
    if (retryAfterMs > 0) throw this.blocked(retryAfterMs);
    return attempt;
  }

  succeed(attempt: AuthAttempt): void {
    for (const key of [attempt.ipKey, attempt.accountKey]) {
      const state = this.states.get(key);
      if (state) {
        state.failures = 0;
        state.blockedUntil = 0;
      }
    }
  }

  fail(attempt: AuthAttempt): void {
    const now = Date.now();
    const states = [this.states.get(attempt.ipKey), this.states.get(attempt.accountKey)].filter(
      (state): state is AttemptState => Boolean(state),
    );
    let longestBlockMs = 0;
    for (const state of states) {
      state.failures += 1;
      if (state.failures < this.failuresBeforeBlock) continue;
      const exponent = state.failures - this.failuresBeforeBlock;
      const blockMs = Math.min(this.baseBlockMs * 2 ** exponent, this.maxBlockMs);
      state.blockedUntil = Math.max(state.blockedUntil, now + blockMs);
      longestBlockMs = Math.max(longestBlockMs, blockMs);
    }
    if (longestBlockMs > 0) {
      this.logger.warn(`Authentication attempts temporarily blocked for account fingerprint ${attempt.accountFingerprint}.`);
    }
  }

  private checkAndRecordAttempt(key: string, maximumAttempts: number, now: number): AttemptState {
    const state = this.stateFor(key, now);
    if (state.blockedUntil > now) throw this.blocked(state.blockedUntil - now);
    state.attempts += 1;
    if (state.attempts > maximumAttempts) {
      state.blockedUntil = now + this.windowMs;
      throw this.blocked(this.windowMs);
    }
    return state;
  }

  private stateFor(key: string, now: number): AttemptState {
    const existing = this.states.get(key);
    if (existing && now - existing.windowStartedAt < this.windowMs) return existing;
    const state = { windowStartedAt: now, attempts: 0, failures: 0, blockedUntil: 0 };
    this.states.set(key, state);
    return state;
  }

  private removeExpired(now: number): void {
    for (const [key, state] of this.states) {
      if (now - state.windowStartedAt >= this.windowMs && state.blockedUntil <= now) this.states.delete(key);
    }
  }

  private blocked(retryAfterMs: number): HttpException {
    const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
    return new HttpException(
      { message: 'Demasiados intentos. Espere antes de volver a intentarlo.', retryAfterSeconds },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
