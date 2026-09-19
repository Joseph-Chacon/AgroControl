import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { IS_PUBLIC_KEY } from './public.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { ACCESS_COOKIE, readCookie } from './auth-cookies';

export interface AuthenticatedUser {
  sub: string;
  email: string;
  roles: string[];
  ver: number;
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, headerToken] = request.headers.authorization?.split(' ') ?? [];
    const token = scheme === 'Bearer' ? headerToken : readCookie(request, ACCESS_COOKIE);
    if (!token) throw new UnauthorizedException('Se requiere una sesión válida.');

    try {
      const tokenUser = await this.jwt.verifyAsync<AuthenticatedUser>(token, {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });
      const user = await this.prisma.user.findUnique({
        where: { id: tokenUser.sub },
        include: { roles: { include: { role: true } } },
      });
      const currentRoles = user?.roles.map(({ role }) => role.code).sort() ?? [];
      const tokenRoles = [...tokenUser.roles].sort();
      if (!user || !user.isActive || user.sessionVersion !== tokenUser.ver || currentRoles.join('|') !== tokenRoles.join('|'))
        throw new UnauthorizedException('La sesión fue revocada.');
      request.user = { ...tokenUser, email: user.email, roles: currentRoles };
      return true;
    } catch {
      throw new UnauthorizedException('La sesión expiró o no es válida.');
    }
  }
}
