import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { BootstrapAdminDto } from './dto/bootstrap-admin.dto';
import { LoginDto } from './dto/login.dto';

type SessionUser = { id: string; email: string; firstName: string; lastName: string; sessionVersion: number; roles: string[] };
type RefreshPayload = { sub: string; jti: string; ver: number; type: 'refresh' };

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService, private readonly config: ConfigService) {}

  isInitialSetupEnabled(): boolean {
    return this.config.get<string>('ENABLE_INITIAL_SETUP') === 'true';
  }

  async bootstrapAdmin(dto: BootstrapAdminDto) {
    if (!this.isInitialSetupEnabled()) throw new UnauthorizedException('La configuración inicial no está habilitada.');
    if (dto.setupToken !== this.config.getOrThrow<string>('INITIAL_SETUP_TOKEN')) throw new UnauthorizedException('Token de configuración inválido.');
    const passwordHash = await bcrypt.hash(dto.password, 12);
    let user: SessionUser;
    try {
      user = await this.prisma.$transaction(async (tx) => {
        const setupState = await tx.setupState.findUnique({ where: { key: 'INITIAL_SETUP' } });
        if (setupState || (await tx.user.count()) > 0) throw new ConflictException('La configuración inicial ya fue completada.');
        await tx.setupState.create({ data: { key: 'INITIAL_SETUP' } });
        const role = await tx.role.upsert({ where: { code: 'ADMIN' }, update: {}, create: { code: 'ADMIN', name: 'Administrador' } });
        const created = await tx.user.create({ data: { email: dto.email.toLowerCase(), firstName: dto.firstName, lastName: dto.lastName, passwordHash } });
        await tx.userRole.create({ data: { userId: created.id, roleId: role.id } });
        return { ...created, roles: ['ADMIN'] };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('La configuración inicial ya fue completada.');
      throw error;
    }
    return this.createSession(user);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() }, include: { roles: { include: { role: true } } } });
    if (!user || !user.isActive || !(await bcrypt.compare(dto.password, user.passwordHash))) throw new UnauthorizedException('Credenciales inválidas.');
    return this.createSession({ ...user, roles: user.roles.map(({ role }) => role.code) });
  }

  async refresh(refreshToken: string) {
    const payload = await this.verifyRefreshToken(refreshToken);
    const session = await this.prisma.authSession.findUnique({ where: { id: payload.jti }, include: { user: { include: { roles: { include: { role: true } } } } } });
    if (!session || session.userId !== payload.sub || session.revokedAt || session.expiresAt <= new Date() || !session.user.isActive || session.user.sessionVersion !== payload.ver || !(await bcrypt.compare(refreshToken, session.tokenHash)))
      throw new UnauthorizedException('La sesión expiró o fue revocada.');
    const user: SessionUser = { ...session.user, roles: session.user.roles.map(({ role }) => role.code) };
    const tokens = await this.prepareTokens(user);
    const rotated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.authSession.updateMany({ where: { id: session.id, userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
      if (result.count !== 1) return false;
      await tx.authSession.create({ data: { id: tokens.sessionId, userId: user.id, tokenHash: tokens.refreshTokenHash, expiresAt: tokens.refreshExpiresAt } });
      return true;
    });
    if (!rotated) throw new UnauthorizedException('El token de renovación ya fue utilizado.');
    return this.response(user, tokens.accessToken, tokens.refreshToken);
  }

  async logout(refreshToken: string): Promise<void> {
    const payload = await this.verifyRefreshToken(refreshToken);
    await this.prisma.authSession.updateMany({ where: { id: payload.jti, userId: payload.sub, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  private async createSession(user: SessionUser) {
    const tokens = await this.prepareTokens(user);
    await this.prisma.authSession.create({ data: { id: tokens.sessionId, userId: user.id, tokenHash: tokens.refreshTokenHash, expiresAt: tokens.refreshExpiresAt } });
    return this.response(user, tokens.accessToken, tokens.refreshToken);
  }

  private async prepareTokens(user: SessionUser) {
    const sessionId = randomUUID();
    const accessToken = await this.jwt.signAsync({ sub: user.id, email: user.email, roles: user.roles, ver: user.sessionVersion });
    const refreshToken = await this.jwt.signAsync({ sub: user.id, jti: sessionId, ver: user.sessionVersion, type: 'refresh' }, { secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'), expiresIn: '7d' });
    return { sessionId, accessToken, refreshToken, refreshTokenHash: await bcrypt.hash(refreshToken, 12), refreshExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1_000) };
  }

  private response(user: SessionUser, accessToken: string, refreshToken: string) {
    return { accessToken, refreshToken, user: { id: user.id, email: user.email, name: `${user.firstName} ${user.lastName}`, roles: user.roles } };
  }

  private async verifyRefreshToken(token: string): Promise<RefreshPayload> {
    try {
      const payload = await this.jwt.verifyAsync<RefreshPayload>(token, { secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET') });
      if (payload.type !== 'refresh' || !payload.sub || !payload.jti || !Number.isInteger(payload.ver)) throw new Error();
      return payload;
    } catch {
      throw new UnauthorizedException('El token de renovación no es válido.');
    }
  }
}
