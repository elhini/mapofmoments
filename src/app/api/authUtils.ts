import type { User } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';

import { createRequestAuth } from '@/app/api/createRequestAuth';

export const authCallbackPath = '/auth-callback';

export function getAuthOrigin(req: NextRequest) {
    // Next.js normalizes loopback addresses to localhost, which changes the cookie host.
    const host = req.headers.get('Host');
    if (!host || !/^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d+)?$/i.test(host))
        return req.nextUrl.origin;
    try {
        return new URL(`${req.nextUrl.protocol}//${host}`).origin;
    } catch {
        return req.nextUrl.origin;
    }
}

export function redirectAfterAuth(req: NextRequest, path: string) {
    const response = NextResponse.redirect(new URL(path, getAuthOrigin(req)), 303);
    response.headers.set('Referrer-Policy', 'no-referrer');
    return response;
}

export function getBearerToken(req: NextRequest) {
    return /^Bearer\s+(\S+)$/i.exec(req.headers.get('Authorization') ?? '')?.[1];
}

export async function getCurrentUser(req: NextRequest) {
    const { supabase } = createRequestAuth(req);
    const { data } = await supabase.auth.getUser(getBearerToken(req));
    return data.user ?? ({} as User);
}
