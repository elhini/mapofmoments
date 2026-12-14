import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { redirectAfterAuth } from '@/app/api/authUtils';
import { createRequestAuth } from '@/app/api/createRequestAuth';

export async function POST(req: NextRequest) {
    const { supabase, respond } = createRequestAuth(req);
    const { error } = await supabase.auth.signOut({ scope: 'local' });

    if (error) {
        return respond(NextResponse.json({ error: error.message }, { status: 401 }));
    }

    return respond(redirectAfterAuth(req, '/login'));
}
