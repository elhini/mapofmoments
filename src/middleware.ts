import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import {
    authCallbackPath,
    getAuthOrigin,
    getBearerToken,
    redirectAfterAuth,
} from '@/app/api/authUtils';
import { createRequestAuth } from '@/app/api/createRequestAuth';
import { MAP_PAGE } from '@/constants/pages';

export const config = { matcher: ['/((?!_next|favicon.ico|static).*)'] };

const authStartPages = ['/register', '/login'];

const publicAuthWrites = ['/api/login', '/api/register', '/api/logout', '/api/reset-password'];
const authWriteRoutes = [...publicAuthWrites, '/api/update-password'];
const publicPaths = [
    '/',
    '/about',
    '/verify-email',
    '/reset-password',
    authCallbackPath,
    '/api/auth/google',
    ...publicAuthWrites,
];
const sharedPaths = ['/share', '/api/moments/shared', '/api/images/shared'];

export async function middleware(req: NextRequest) {
    const { pathname } = req.nextUrl;
    const requestOrigin = req.headers.get('Origin');
    if (
        req.method === 'POST' &&
        authWriteRoutes.includes(pathname) &&
        requestOrigin &&
        requestOrigin !== getAuthOrigin(req)
    ) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const isPublicPath = publicPaths.includes(pathname);
    const isSharedPath = sharedPaths.some(
        (path) => pathname === path || pathname.startsWith(`${path}/`),
    );
    if (isPublicPath || isSharedPath) return NextResponse.next();

    const isAuthStart = authStartPages.includes(pathname);
    const { supabase, respond } = createRequestAuth(req);
    const { data, error } = await supabase.auth.getUser(getBearerToken(req));
    const signedIn = !error && Boolean(data.user?.id);
    if (!signedIn && !isAuthStart) return respond(redirectAfterAuth(req, '/login'));
    if (signedIn && isAuthStart) return respond(redirectAfterAuth(req, MAP_PAGE));

    return respond(NextResponse.next({ request: { headers: req.headers } }));
}
