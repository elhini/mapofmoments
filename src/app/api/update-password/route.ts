import { NextResponse, type NextRequest } from 'next/server';

import { createRequestAuth } from '@/app/api/createRequestAuth';

export async function POST(req: NextRequest) {
    const body = await req.json().catch(() => null);
    const password = body?.password;
    if (typeof password !== 'string' || !password) {
        return NextResponse.json({ error: 'Password is required' }, { status: 400 });
    }

    const { supabase, respond } = createRequestAuth(req);
    const { data, error: userError } = await supabase.auth.getUser();
    if (userError || !data.user)
        return respond(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }));

    const { error } = await supabase.auth.updateUser({ password });
    if (error) return respond(NextResponse.json({ error: error.message }, { status: 400 }));

    return respond(new NextResponse(null, { status: 204 }));
}
