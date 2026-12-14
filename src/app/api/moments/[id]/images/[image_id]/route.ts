import { type NextRequest, NextResponse } from 'next/server';

import { getCurrentUser } from '@/app/api/authUtils';
import { getOwnedMoment } from '@/app/api/moments/getOwnedMoment';
import { deleteImage } from '@/app/api/moments/[id]/images/[image_id]/deleteImage';

// Удаление существующего изображения
export async function DELETE(
    req: NextRequest,
    context: { params: Promise<{ id: string; image_id: string }> },
) {
    const user = await getCurrentUser(req);
    if (!user.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id: momentId, image_id: imageId } = await context.params;
    const { data: moment, error: momentError } = await getOwnedMoment(momentId, user.id);
    if (momentError) {
        return NextResponse.json({ error: momentError.message }, { status: 500 });
    }
    if (!moment) return NextResponse.json({ error: 'Moment not found' }, { status: 404 });

    const { error, status } = await deleteImage(imageId, user.id, momentId);
    if (error) {
        return NextResponse.json({ error: 'Delete image error, ' + error }, { status });
    }

    return NextResponse.json({});
}
