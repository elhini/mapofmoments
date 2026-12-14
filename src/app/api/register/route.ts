import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { authCallbackPath, getAuthOrigin, redirectAfterAuth } from '@/app/api/authUtils';
import { createRequestAuth } from '@/app/api/createRequestAuth';
import { MAP_PAGE } from '@/constants/pages';

// api/register
export async function POST(req: NextRequest) {
    const body = await req.json().catch(() => null);
    const { email, password } = body ?? {};
    if (typeof email !== 'string' || !email || typeof password !== 'string' || !password) {
        return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
    }

    const { supabase, respond } = createRequestAuth(req);
    const emailRedirectTo = new URL(authCallbackPath, getAuthOrigin(req)).toString();
    const params = { email, password, options: { emailRedirectTo } };
    const { data, error } = await supabase.auth.signUp(params);

    if (error) {
        return respond(NextResponse.json({ error: error.message }, { status: 401 }));
    }

    return respond(redirectAfterAuth(req, data.session ? MAP_PAGE : '/verify-email'));
}
