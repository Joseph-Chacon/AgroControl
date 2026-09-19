import { HttpStatus } from '@nestjs/common';
import { AuthRateLimitService } from './auth-rate-limit.service';

describe('AuthRateLimitService', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('blocks an account and IP after five failed attempts', () => {
    const service = new AuthRateLimitService();
    for (let index = 0; index < 5; index += 1) service.fail(service.begin('203.0.113.10', 'admin@example.com', 'login'));

    try {
      service.begin('203.0.113.10', 'admin@example.com', 'login');
      fail('Expected the sixth failed attempt to be blocked.');
    } catch (error) {
      expect((error as { getStatus: () => number }).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    }
  });

  it('clears the account failure counter after a successful login', () => {
    const service = new AuthRateLimitService();
    for (let index = 0; index < 4; index += 1) service.fail(service.begin('203.0.113.10', 'admin@example.com', 'login'));

    service.succeed(service.begin('203.0.113.10', 'admin@example.com', 'login'));
    for (let index = 0; index < 4; index += 1) service.fail(service.begin('203.0.113.10', 'admin@example.com', 'login'));

    expect(() => service.begin('203.0.113.10', 'admin@example.com', 'login')).not.toThrow();
  });
});
