import { type NextRequest, NextResponse } from 'next/server';

import { getSupabaseServiceClient } from '@/app/api/getSupabaseServiceClient';
import { getCurrentUser } from '@/app/api/authUtils';
import { getOwnedMoment } from '@/app/api/moments/getOwnedMoment';
import { buildLocationString } from '@/app/api/coordUtils';
import { upsertTags } from '@/app/api/tags/upsertTags';
import { validateMomentTags } from '@/app/api/tags/validateMomentTags';
import { deleteImages } from '@/app/api/moments/[id]/images/[image_id]/deleteImages';

import type { Moment } from '@/types/moment';

// Изменение существующей точки
export async function PUT(req: NextRequest, context: { params: Promise<{ id: string }> }) {
    const supabase = getSupabaseServiceClient();
    const user = await getCurrentUser(req);
    if (!user.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body: Moment = await req.json();
    const { title, description, date, not_exact_date, location } = body;
    if (!title || !location?.coordinates) {
        return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }

    const tagError = await validateMomentTags(supabase, user.id, body.tags);
    if (tagError)
        return NextResponse.json({ error: tagError.message }, { status: tagError.status });

    const { data, error } = await supabase
        .from('moments')
        .update({
            title,
            description,
            date,
            not_exact_date,
            location: buildLocationString(location),
        })
        .eq('id', (await context.params).id)
        .eq('user_id', user.id)
        .select()
        .single();

    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (!data) {
        return NextResponse.json({ error: 'Moment not found' }, { status: 404 });
    }

    const { tags, error: tagsError } = await upsertTags(user.id, data.id, body.tags);
    if (tagsError) {
        return NextResponse.json({ error: 'Tags error, ' + tagsError }, { status: 500 });
    }

    return NextResponse.json({ ...data, tags });
}

// Удаление существующей точки
export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
    const supabase = getSupabaseServiceClient();
    const user = await getCurrentUser(req);
    if (!user.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const momentId = (await context.params).id;
    const { data: moment, error: momentError } = await getOwnedMoment(momentId, user.id);
    if (momentError) {
        return NextResponse.json({ error: momentError.message }, { status: 500 });
    }
    if (!moment) return NextResponse.json({ error: 'Moment not found' }, { status: 404 });

    const { error: imagesError } = await deleteImages(momentId, user.id);
    if (imagesError) {
        return NextResponse.json({ error: 'Delete images error, ' + imagesError }, { status: 500 });
    }

    const { error } = await supabase
        .from('moments')
        .delete()
        .eq('id', momentId)
        .eq('user_id', user.id);

    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({});
}
