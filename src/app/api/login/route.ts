import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { redirectAfterAuth } from '@/app/api/authUtils';
import { createRequestAuth } from '@/app/api/createRequestAuth';
import { MAP_PAGE } from '@/constants/pages';

// api/login
export async function POST(req: NextRequest) {
    const body = await req.json().catch(() => null);
    const { email, password } = body ?? {};
    if (typeof email !== 'string' || !email || typeof password !== 'string' || !password) {
        return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
    }

    const { supabase, respond } = createRequestAuth(req);
    const params = { email, password };
    const { data, error } = await supabase.auth.signInWithPassword(params);

    if (error) {
        return respond(NextResponse.json({ error: error.message }, { status: 401 }));
    }

    if (!data.session) {
        return respond(
            NextResponse.json({ error: 'Could not establish a session' }, { status: 500 }),
        );
    }
    return respond(redirectAfterAuth(req, MAP_PAGE));
}
