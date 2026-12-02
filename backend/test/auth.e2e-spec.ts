import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import type { AuthUser, TokensResponse } from '../src/auth/auth.service';
import type { LoginDto } from '../src/auth/dto/login.dto';
import type { RegisterDto } from '../src/auth/dto/register.dto';
import {
  createHttpTestApp,
  setCookieHeaders,
  TEST_JWT_SECRET,
  TEST_USER,
} from './helpers/http-app';

/**
 * HTTP-level tests for the auth surface.
 *
 * These boot a real Nest app (global JWT guard, global validation pipe,
 * cookie parser) with a faked auth service — routing, guards, DTO validation
 * and the cookie contract are all exercised end to end.
 */

const TOKENS: TokensResponse = {
  accessToken: 'access-token-value',
  refreshToken: 'refresh-token-value',
  user: TEST_USER,
};

const mockAuthService = {
  register: jest.fn<Promise<TokensResponse>, [RegisterDto]>(),
  login: jest.fn<Promise<TokensResponse>, [LoginDto]>(),
  refresh: jest.fn<Promise<TokensResponse>, [string]>(),
  logout: jest.fn<Promise<void>, [string]>(),
  issueTokens: jest.fn<Promise<TokensResponse>, [string]>(),
  forgotPassword: jest.fn<Promise<{ success: boolean }>, [string]>(),
  resetPassword: jest.fn<Promise<TokensResponse>, [string, string]>(),
};

const mockConfigService = {
  get: jest.fn((key: string): string | undefined =>
    key === 'NODE_ENV' ? 'test' : undefined,
  ),
  getOrThrow: jest.fn((key: string): string => {
    if (key === 'FRONTEND_URL') return 'http://localhost:3000';
    if (key === 'JWT_SECRET') return TEST_JWT_SECRET;
    return '';
  }),
};

describe('Auth HTTP surface', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = (await createHttpTestApp({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    })) as INestApplication<App>;
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /auth/register', () => {
    it('returns the tokens and sets both auth cookies as httpOnly', async () => {
      mockAuthService.register.mockResolvedValue(TOKENS);

      const response = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: 'new@example.com',
          password: 'password123',
          name: 'New User',
        });

      expect(response.status).toBe(201);
      expect(response.body).toEqual(TOKENS);

      const cookies = setCookieHeaders(response);
      const accessCookie = cookies.find((c) =>
        c.startsWith('tb_access_token='),
      );
      const refreshCookie = cookies.find((c) =>
        c.startsWith('tb_refresh_token='),
      );
      expect(accessCookie).toBeDefined();
      expect(accessCookie).toContain('HttpOnly');
      expect(accessCookie).toContain('SameSite=Lax');
      expect(refreshCookie).toBeDefined();
      expect(refreshCookie).toContain('HttpOnly');
    });

    it('rejects a payload that fails DTO validation', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/register')
        .send({ email: 'not-an-email', password: 'short', name: '' });

      expect(response.status).toBe(400);
      expect(mockAuthService.register).not.toHaveBeenCalled();
    });
  });

  describe('POST /auth/refresh', () => {
    it('rotates the cookies when the refresh cookie is present', async () => {
      mockAuthService.refresh.mockResolvedValue(TOKENS);

      const response = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Cookie', ['tb_refresh_token=refresh-token-value'])
        .send({});

      expect(response.status).toBe(201);
      expect(mockAuthService.refresh).toHaveBeenCalledWith(
        'refresh-token-value',
      );
      expect(setCookieHeaders(response)).toEqual(
        expect.arrayContaining([
          expect.stringContaining('tb_refresh_token=refresh-token-value'),
        ]),
      );
    });

    it('rejects a refresh without a token', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({});

      expect(response.status).toBe(401);
      expect(mockAuthService.refresh).not.toHaveBeenCalled();
    });
  });

  describe('POST /auth/logout', () => {
    it('clears both auth cookies', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Cookie', ['tb_refresh_token=refresh-token-value'])
        .send({});

      expect(response.status).toBe(201);
      expect(mockAuthService.logout).toHaveBeenCalledWith(
        'refresh-token-value',
      );
      const cookies = setCookieHeaders(response);
      expect(cookies.some((c) => c.includes('tb_access_token=;'))).toBe(true);
      expect(cookies.some((c) => c.includes('tb_refresh_token=;'))).toBe(true);
    });
  });

  describe('GET /auth/google/callback', () => {
    it('redirects without leaking the access token in the URL', async () => {
      mockAuthService.issueTokens.mockResolvedValue(TOKENS);

      const response = await request(app.getHttpServer()).get(
        '/auth/google/callback',
      );

      expect(response.status).toBe(302);
      expect(response.headers.location).toBe(
        'http://localhost:3000/auth/callback',
      );
      // No token in the query string — it would leak into history and logs.
      expect(response.headers.location).not.toContain('access_token');
      expect(response.headers.location).not.toContain('refresh_token');
      expect(setCookieHeaders(response).length).toBeGreaterThan(0);
    });
  });

  describe('GET /auth/me', () => {
    it('is protected — anonymous callers get 401', async () => {
      const response = await request(app.getHttpServer()).get('/auth/me');

      expect(response.status).toBe(401);
    });

    it('returns the authenticated user for a valid bearer token', async () => {
      const jwt = new JwtService({ secret: TEST_JWT_SECRET });
      const token = jwt.sign({ sub: TEST_USER.id, email: TEST_USER.email });

      const response = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(200);
      const body = response.body as { user: AuthUser };
      expect(body.user).toEqual(TEST_USER);
    });
  });
});
