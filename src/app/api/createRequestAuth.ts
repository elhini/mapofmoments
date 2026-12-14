import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

import { supabaseAnonKey, supabaseUrl } from '@/constants/supabaseConfig';

const sessionCookieMaxAge = 7 * 24 * 60 * 60;
const legacyCookie = 'sb-access-token';

export function createRequestAuth(req: NextRequest) {
    if (!supabaseUrl || !supabaseAnonKey) throw new Error('Missing public Supabase configuration');

    const pending = new NextResponse();
    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
        cookieOptions: { httpOnly: true, secure: req.nextUrl.protocol === 'https:' },
        cookies: {
            getAll: () => req.cookies.getAll(),
            setAll(cookies, headers) {
                for (const { name, value, options } of cookies) {
                    if (options.maxAge === 0) req.cookies.delete(name);
                    else req.cookies.set(name, value);

                    pending.cookies.set(name, value, {
                        ...options,
                        maxAge: Math.min(
                            options.maxAge ?? sessionCookieMaxAge,
                            sessionCookieMaxAge,
                        ),
                    });
                }
                for (const [name, value] of Object.entries(headers))
                    pending.headers.set(name, value);
            },
        },
    });

    return {
        supabase,
        respond(response: NextResponse) {
            response.headers.set('Cache-Control', 'private, no-store');
            for (const [name, value] of pending.headers) {
                if (name !== 'set-cookie') response.headers.set(name, value);
            }
            for (const cookie of pending.cookies.getAll()) response.cookies.set(cookie);
            if (req.cookies.has(legacyCookie)) response.cookies.delete(legacyCookie);
            return response;
        },
    };
}
