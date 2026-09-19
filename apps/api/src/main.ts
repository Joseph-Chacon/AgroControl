import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import type { NextFunction, Request, Response } from 'express';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
  const config = app.get(ConfigService);
  const isProduction = config.get<string>('NODE_ENV') === 'production';
  if (isProduction) {
    const required = ['DATABASE_URL', 'FRONTEND_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'INITIAL_SETUP_TOKEN'];
    const missing = required.filter((name) => !config.get<string>(name)?.trim());
    if (missing.length) throw new Error(`Missing required production environment variables: ${missing.join(', ')}`);
  }
  const frontendUrl = isProduction ? config.getOrThrow<string>('FRONTEND_URL') : config.get<string>('FRONTEND_URL', 'http://localhost:4200');

  app.setGlobalPrefix('api/v1');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          connectSrc: ["'self'"],
          fontSrc: ["'self'", 'data:'],
          frameAncestors: ["'none'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          objectSrc: ["'none'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          upgradeInsecureRequests: isProduction ? [] : null,
        },
      },
      crossOriginEmbedderPolicy: false,
      frameguard: { action: 'deny' },
      hsts: isProduction ? undefined : false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(), payment=(), usb=()');
    next();
  });
  app.enableCors({
    origin: frontendUrl.split(',').map((origin) => origin.trim()),
    credentials: true,
  });

  if (isProduction) {
    // Render serves the API and the Angular bundle from the same public origin.
    // This keeps session cookies first-party and lets the frontend use /api/v1.
    const frontendDirectory = join(__dirname, '../../web/dist/agrocontrol-web/browser');
    const frontendIndex = join(frontendDirectory, 'index.html');
    if (!existsSync(frontendIndex)) {
      throw new Error(`Frontend bundle not found at ${frontendIndex}. Build @agrocontrol/web before starting the API.`);
    }

    app.useStaticAssets(frontendDirectory, { index: false });
    app.use((request: Request, response: Response, next: NextFunction) => {
      if (request.path === '/api' || request.path.startsWith('/api/') || extname(request.path)) return next();
      response.sendFile(frontendIndex, (error) => {
        if (error) next(error);
      });
    });
  }

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );

  if (!isProduction) {
    const swagger = new DocumentBuilder()
      .setTitle('AgroControl API')
      .setDescription('API para la gestión operativa y financiera de fincas agrícolas.')
      .setVersion('1.0')
      .build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, swagger));
  }

  const port = config.get<number>('PORT', 3000);
  await app.listen(port);
}

void bootstrap();
