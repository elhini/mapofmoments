import { NextResponse, type NextRequest } from 'next/server';

import { authCallbackPath, getAuthOrigin } from '@/app/api/authUtils';
import { createRequestAuth } from '@/app/api/createRequestAuth';

export async function POST(req: NextRequest) {
    const body = await req.json().catch(() => null);
    const email = body?.email;
    if (typeof email !== 'string' || !email) {
        return NextResponse.json({ error: 'Email is required' }, { status: 400 });
    }

    const { supabase, respond } = createRequestAuth(req);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: new URL(authCallbackPath, getAuthOrigin(req)).toString(),
    });

    if (error) return respond(NextResponse.json({ error: error.message }, { status: 400 }));

    return respond(new NextResponse(null, { status: 204 }));
}
