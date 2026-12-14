// @vitest-environment node

import { createHash } from 'node:crypto';
import { NextRequest, type NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GET as startGoogle } from '@/app/api/auth/google/route';
import { getCurrentUser } from '@/app/api/authUtils';
import { POST as login } from '@/app/api/login/route';
import { POST as logout } from '@/app/api/logout/route';
import { POST as register } from '@/app/api/register/route';
import { POST as resetPassword } from '@/app/api/reset-password/route';
import { POST as updatePassword } from '@/app/api/update-password/route';
import { GET as completeAuth } from '@/app/auth-callback/route';
import { middleware } from '@/middleware';

vi.mock('@/constants/supabaseConfig', () => ({
    supabaseUrl: 'https://auth-fixture.supabase.co',
    supabaseAnonKey: 'fixture-public-key',
}));

const origin = 'https://moments.example';
const user = { id: '36a5b422-766c-432d-ae60-4c57c096b882', email: 'member@example.com' };
const credentials = { email: user.email, password: 'fixture-password' };
const fetchAuth = vi.fn<typeof fetch>();

function makeRequest(path: string, cookies = '', body?: object, requestOrigin?: string) {
    return new NextRequest(`${origin}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: {
            cookie: cookies,
            ...(body ? { 'content-type': 'application/json' } : {}),
            ...(requestOrigin ? { origin: requestOrigin } : {}),
        },
        body: body && JSON.stringify(body),
    });
}

function cookiesFrom(response: NextResponse) {
    return response.cookies
        .getAll()
        .filter(({ maxAge }) => maxAge !== 0)
        .map(({ name, value }) => `${name}=${encodeURIComponent(value)}`)
        .join('; ');
}

function session(accessToken = 'fixture-access-token', expiresIn = 3600) {
    return Response.json({
        access_token: accessToken,
        refresh_token: `refresh-${accessToken}`,
        token_type: 'bearer',
        expires_in: expiresIn,
        user,
    });
}

function observedRequest(index: number) {
    const [url, options] = fetchAuth.mock.calls[index];
    return {
        url: new URL(String(url)),
        headers: new Headers(options?.headers),
        body: options?.body,
    };
}

beforeEach(() => {
    fetchAuth.mockReset();
    vi.stubGlobal('fetch', fetchAuth);
});

afterEach(() => vi.unstubAllGlobals());

describe('auth middleware', () => {
    it.each(['/', '/about', '/login', '/auth-callback', '/share/tag/id'])(
        'allows %s without a session',
        async (path) => {
            const response = await middleware(makeRequest(path));

            expect(response.headers.get('x-middleware-next')).toBe('1');
            expect(fetchAuth).not.toHaveBeenCalled();
        },
    );

    it.each(['/map', '/update-password'])('redirects %s without a session', async (path) => {
        const response = await middleware(makeRequest(path));

        expect(response.status).toBe(303);
        expect(response.headers.get('location')).toBe(`${origin}/login`);
    });

    it('rejects a cross-origin auth write before it reaches the handler', async () => {
        const response = await middleware(
            makeRequest('/api/login', '', credentials, 'https://other.example'),
        );

        expect(response.status).toBe(403);
        expect(fetchAuth).not.toHaveBeenCalled();
    });

    it('matches the HTTP host when Next.js normalizes loopback URLs', async () => {
        const host = '127.0.0.1:3000';
        const request = new NextRequest(`http://${host}/api/logout`, {
            method: 'POST',
            headers: { host, origin: `http://${host}` },
        });

        const response = await middleware(request);

        expect(response.headers.get('x-middleware-next')).toBe('1');
        const google = await startGoogle(
            new NextRequest(`http://${host}/api/auth/google`, { headers: { host } }),
        );
        const authorize = new URL(google.headers.get('location')!);
        expect(authorize.searchParams.get('redirect_to')).toBe(`http://${host}/auth-callback`);
    });

    it('sends an authenticated visitor from login to the map', async () => {
        fetchAuth.mockResolvedValueOnce(session()).mockResolvedValueOnce(Response.json(user));
        const signedIn = await login(makeRequest('/api/login', '', credentials));

        const response = await middleware(makeRequest('/login', cookiesFrom(signedIn)));

        expect(response.headers.get('location')).toBe(`${origin}/map`);
    });

    it('forwards a refreshed session to both the handler and the browser', async () => {
        fetchAuth
            .mockResolvedValueOnce(session('expired-access-token', -120))
            .mockResolvedValueOnce(session('new-access-token'))
            .mockResolvedValueOnce(Response.json(user))
            .mockResolvedValueOnce(Response.json(user));
        const initial = await login(makeRequest('/api/login', '', credentials));

        const response = await middleware(makeRequest('/api/users/me', cookiesFrom(initial)));

        expect(response.headers.get('x-middleware-next')).toBe('1');
        expect(observedRequest(1).url.searchParams.get('grant_type')).toBe('refresh_token');
        expect(observedRequest(2).headers.get('authorization')).toBe('Bearer new-access-token');
        expect(cookiesFrom(response)).not.toBe(cookiesFrom(initial));
        expect(response.headers.get('cache-control')).toContain('no-store');

        const forwardedCookies = response.headers.get('x-middleware-request-cookie');
        expect(forwardedCookies).toBe(cookiesFrom(response));
        expect(await getCurrentUser(makeRequest('/api/users/me', forwardedCookies!))).toMatchObject(
            user,
        );
        expect(observedRequest(3).headers.get('authorization')).toBe('Bearer new-access-token');
        expect(fetchAuth).toHaveBeenCalledTimes(4);
    });
});

describe('auth routes', () => {
    it('exchanges the Google code with its matching PKCE verifier', async () => {
        const start = await startGoogle(makeRequest('/api/auth/google'));
        const authorize = new URL(start.headers.get('location')!);

        expect(authorize.pathname).toBe('/auth/v1/authorize');
        expect(authorize.searchParams.get('provider')).toBe('google');
        expect(authorize.searchParams.get('redirect_to')).toBe(`${origin}/auth-callback`);
        expect(authorize.searchParams.get('code_challenge_method')).toBe('s256');
        expect(start.cookies.getAll().some(({ httpOnly, secure }) => httpOnly && secure)).toBe(
            true,
        );

        fetchAuth.mockResolvedValueOnce(session());
        const response = await completeAuth(
            makeRequest('/auth-callback?code=fixture-code', cookiesFrom(start)),
        );
        const { body, url } = observedRequest(0);
        const exchange = JSON.parse(String(body));

        expect(url.searchParams.get('grant_type')).toBe('pkce');
        expect(exchange.auth_code).toBe('fixture-code');
        expect(createHash('sha256').update(exchange.code_verifier).digest('base64url')).toBe(
            authorize.searchParams.get('code_challenge'),
        );
        expect(response.headers.get('location')).toBe(`${origin}/map`);
        expect(response.headers.get('referrer-policy')).toBe('no-referrer');
        expect(
            response.cookies
                .getAll()
                .some(({ httpOnly, secure, value }) => Boolean(value) && httpOnly && secure),
        ).toBe(true);
    });

    it('redirects a callback without a matching verifier to the login error', async () => {
        const response = await completeAuth(makeRequest('/auth-callback?code=fixture-code'));

        expect(response.headers.get('location')).toBe(`${origin}/login?authError=1`);
        expect(cookiesFrom(response)).toBe('');
        expect(fetchAuth).not.toHaveBeenCalled();
    });

    it('does not establish a session from callback query parameters other than the code', async () => {
        const response = await completeAuth(makeRequest('/auth-callback?accessToken=fixture'));

        expect(response.headers.get('location')).toBe(`${origin}/login?authError=1`);
        expect(cookiesFrom(response)).toBe('');
        expect(fetchAuth).not.toHaveBeenCalled();
    });

    it('starts email confirmation and completes it through the same callback', async () => {
        fetchAuth.mockResolvedValueOnce(Response.json({ user })).mockResolvedValueOnce(session());

        const signup = await register(makeRequest('/api/register', '', credentials));
        expect(signup.headers.get('location')).toBe(`${origin}/verify-email`);
        expect(observedRequest(0).url.searchParams.get('redirect_to')).toBe(
            `${origin}/auth-callback`,
        );
        expect(JSON.parse(String(observedRequest(0).body)).code_challenge_method).toBe('s256');

        const verified = await completeAuth(
            makeRequest('/auth-callback?code=confirm-code', cookiesFrom(signup)),
        );
        expect(verified.headers.get('location')).toBe(`${origin}/map`);
        expect(cookiesFrom(verified)).toBeTruthy();
    });

    it('creates a recovery session before allowing a password update', async () => {
        fetchAuth
            .mockResolvedValueOnce(Response.json({}))
            .mockResolvedValueOnce(session())
            .mockResolvedValueOnce(Response.json(user))
            .mockResolvedValueOnce(Response.json(user));

        const reset = await resetPassword(
            makeRequest('/api/reset-password', '', { email: user.email }),
        );
        expect(reset.status).toBe(204);
        expect(observedRequest(0).url.searchParams.get('redirect_to')).toBe(
            `${origin}/auth-callback`,
        );

        const recovered = await completeAuth(
            makeRequest('/auth-callback?code=recovery-code', cookiesFrom(reset)),
        );
        expect(recovered.headers.get('location')).toBe(`${origin}/update-password`);

        const update = await updatePassword(
            makeRequest('/api/update-password', cookiesFrom(recovered), {
                password: 'new-password',
            }),
        );
        expect(update.status).toBe(204);
        expect(JSON.parse(String(observedRequest(3).body))).toMatchObject({
            password: 'new-password',
        });
    });

    it('requires an authenticated session for a password update', async () => {
        const response = await updatePassword(
            makeRequest('/api/update-password', '', { password: 'new-password' }),
        );

        expect(response.status).toBe(401);
        expect(fetchAuth).not.toHaveBeenCalled();
    });

    it('stores the password login session and clears it on local logout', async () => {
        fetchAuth
            .mockResolvedValueOnce(session())
            .mockResolvedValueOnce(new Response(null, { status: 204 }));
        const signedIn = await login(makeRequest('/api/login', '', credentials));

        expect(signedIn.headers.get('location')).toBe(`${origin}/map`);
        expect(signedIn.cookies.getAll()[0]).toMatchObject({
            httpOnly: true,
            secure: true,
            sameSite: 'lax',
        });
        expect(observedRequest(0).headers.get('apikey')).toBe('fixture-public-key');

        const signedOut = await logout(makeRequest('/api/logout', cookiesFrom(signedIn), {}));

        expect(observedRequest(1).url.searchParams.get('scope')).toBe('local');
        expect(signedOut.headers.get('location')).toBe(`${origin}/login`);
        expect(signedOut.cookies.getAll()[0]).toMatchObject({ maxAge: 0 });
    });
});
