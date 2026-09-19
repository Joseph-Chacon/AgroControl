import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthService } from './auth.service';

describe('AuthService bootstrapAdmin', () => {
  const dto = {
    email: 'admin@example.com',
    firstName: 'Admin',
    lastName: 'AgroControl',
    password: 'a-secure-password',
    setupToken: 'a-secure-initial-setup-token',
  };

  it('converts a concurrent setup-state unique conflict into a safe conflict response', async () => {
    const prisma = {
      $transaction: jest.fn().mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed.', { code: 'P2002', clientVersion: '7.9.1' }),
      ),
    };
    const jwt = { signAsync: jest.fn() };
    const config = {
      getOrThrow: jest.fn().mockReturnValue(dto.setupToken),
      get: jest.fn().mockImplementation((key: string) => (key === 'ENABLE_INITIAL_SETUP' ? 'true' : undefined)),
    };
    const service = new AuthService(prisma as never, jwt as never, config as never);

    await expect(service.bootstrapAdmin(dto)).rejects.toThrow(new ConflictException('La configuración inicial ya fue completada.'));
  });
});
