import { Body, Controller, HttpCode, HttpStatus, NotFoundException, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { BootstrapAdminDto } from './dto/bootstrap-admin.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { Public } from './public.decorator';
import { AuthRateLimitService } from './auth-rate-limit.service';
import { clearSessionCookies, readCookie, REFRESH_COOKIE, setSessionCookies } from './auth-cookies';
@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly rateLimit: AuthRateLimitService,
  ) {}
  @Post('bootstrap-admin')
  @Public()
  @ApiOperation({ summary: 'Crear el primer administrador; se bloquea tras usarlo.' })
  async bootstrapAdmin(@Body() dto: BootstrapAdminDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    if (!this.auth.isInitialSetupEnabled()) throw new NotFoundException();
    const attempt = this.rateLimit.begin(request.ip, dto.email, 'bootstrap');
    try {
      const session = await this.auth.bootstrapAdmin(dto);
      this.rateLimit.succeed(attempt);
      setSessionCookies(response, session.accessToken, session.refreshToken);
      return { user: session.user };
    } catch (error) {
      if (error instanceof UnauthorizedException) this.rateLimit.fail(attempt);
      throw error;
    }
  }
  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Iniciar sesión' })
  async login(@Body() dto: LoginDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const attempt = this.rateLimit.begin(request.ip, dto.email, 'login');
    try {
      const session = await this.auth.login(dto);
      this.rateLimit.succeed(attempt);
      setSessionCookies(response, session.accessToken, session.refreshToken);
      return { user: session.user };
    } catch (error) {
      if (error instanceof UnauthorizedException) this.rateLimit.fail(attempt);
      throw error;
    }
  }

  @Post('refresh')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotar el token de renovación y emitir una nueva sesión de acceso' })
  async refresh(@Body() dto: RefreshTokenDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const session = await this.auth.refresh(this.refreshToken(request, dto));
    setSessionCookies(response, session.accessToken, session.refreshToken);
    return { user: session.user };
  }

  @Post('logout')
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revocar el token de renovación de la sesión actual' })
  async logout(@Body() dto: RefreshTokenDto, @Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<void> {
    await this.auth.logout(this.refreshToken(request, dto));
    clearSessionCookies(response);
  }

  private refreshToken(request: Request, dto: RefreshTokenDto): string {
    const token = readCookie(request, REFRESH_COOKIE) ?? dto.refreshToken;
    if (!token) throw new UnauthorizedException('Se requiere un token de renovación válido.');
    return token;
  }
}
