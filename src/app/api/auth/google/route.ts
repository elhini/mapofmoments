import { NextResponse, type NextRequest } from 'next/server';

import { authCallbackPath, getAuthOrigin, redirectAfterAuth } from '@/app/api/authUtils';
import { createRequestAuth } from '@/app/api/createRequestAuth';

export async function GET(req: NextRequest) {
    const { supabase, respond } = createRequestAuth(req);
    const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: new URL(authCallbackPath, getAuthOrigin(req)).toString() },
    });

    if (error || !data.url) return respond(redirectAfterAuth(req, '/login?authError=1'));

    return respond(NextResponse.redirect(data.url, 303));
}
