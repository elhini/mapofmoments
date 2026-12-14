import type { NextRequest } from 'next/server';

import { redirectAfterAuth } from '@/app/api/authUtils';
import { createRequestAuth } from '@/app/api/createRequestAuth';
import { MAP_PAGE } from '@/constants/pages';

export async function GET(req: NextRequest) {
    const code = req.nextUrl.searchParams.get('code');
    const { supabase, respond } = createRequestAuth(req);

    if (!code) return respond(redirectAfterAuth(req, '/login?authError=1'));

    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.session) return respond(redirectAfterAuth(req, '/login?authError=1'));

    // The PKCE exchange returns redirectType, but the SDK's shared token response type omits it.
    const isRecovery = 'redirectType' in data && data.redirectType === 'recovery';
    return respond(redirectAfterAuth(req, isRecovery ? '/update-password' : MAP_PAGE));
}
