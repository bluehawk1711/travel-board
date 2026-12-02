import {
  ValidationPipe,
  type ExecutionContext,
  type INestApplication,
  type Provider,
  type Type,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AuthGuard, PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import cookieParser from 'cookie-parser';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../src/auth/guards/jwt-auth.guard';
import type { AuthUser } from '../../src/auth/auth.service';

/** Secret used by the fake JWT strategy — test tokens are signed with it. */
export const TEST_JWT_SECRET = 'test-secret';

/** The user every valid test token resolves to. */
export const TEST_USER: AuthUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'user@example.com',
  name: 'Test User',
  avatarUrl: null,
  bio: null,
};

/**
 * Fake JWT strategy: it verifies the signature with the test secret and never
 * touches the database, so HTTP-level tests exercise the real auth guard.
 */
export class TestJwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor() {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: TEST_JWT_SECRET,
    });
  }

  validate(payload: { sub: string; email?: string }): AuthUser {
    return {
      ...TEST_USER,
      id: payload.sub,
      email: payload.email ?? TEST_USER.email,
    };
  }
}

export interface HttpTestAppOptions {
  controllers: Type<unknown>[];
  providers: Provider[];
}

/**
 * Boots a Nest app with the production request wiring: the global JWT guard,
 * the global validation pipe and cookie parsing. Only the services are faked,
 * so routing, guards, DTO validation and cookie handling are all real.
 */
export async function createHttpTestApp(
  options: HttpTestAppOptions,
): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    controllers: options.controllers,
    providers: [
      ...options.providers,
      TestJwtStrategy,
      { provide: APP_GUARD, useClass: JwtAuthGuard },
    ],
  })
    .overrideGuard(AuthGuard('google'))
    .useValue({
      canActivate: (context: ExecutionContext): boolean => {
        const request = context
          .switchToHttp()
          .getRequest<Request & { user?: AuthUser }>();
        request.user = TEST_USER;
        return true;
      },
    })
    .compile();

  const app = moduleRef.createNestApplication();
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.init();
  return app;
}

/** `Set-Cookie` headers as an array (supertest types them as a string). */
export function setCookieHeaders(response: {
  headers: Record<string, string>;
}): string[] {
  const raw = response.headers['set-cookie'];
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}
