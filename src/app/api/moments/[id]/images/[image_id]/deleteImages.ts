import { momentImagesBucket } from '@/constants/buckets';
import { getSupabaseServiceClient } from '@/app/api/getSupabaseServiceClient';
import { isOwnedImagePath } from '@/app/api/moments/[id]/images/isOwnedImagePath';

export const deleteImages = async (momentId: string, userId: string) => {
    const supabase = getSupabaseServiceClient();

    const {
        data: images,
        error: selectionError,
        count,
    } = await supabase
        .from('moment_images')
        .select('id,storage_path', { count: 'exact' })
        .eq('moment_id', momentId)
        .eq('user_id', userId);

    if (selectionError) {
        return { error: 'selection failed: ' + selectionError.message };
    }
    if (!images || count !== images.length) return { error: 'Could not load all images' };
    if (!images.length) return { error: null };
    if (!images.every((image) => isOwnedImagePath(image.storage_path, userId, momentId))) {
        return { error: 'Invalid image storage path' };
    }

    const { data: deletedImages, error: deletionError } = await supabase
        .from('moment_images')
        .delete()
        .eq('moment_id', momentId)
        .eq('user_id', userId)
        .in(
            'id',
            images.map((image) => image.id),
        )
        .in(
            'storage_path',
            images.map((image) => image.storage_path),
        )
        .select('storage_path');

    if (deletionError) {
        return { error: 'deletion failed: ' + deletionError.message };
    }

    if (deletedImages?.length) {
        const { error: removalError } = await supabase.storage
            .from(momentImagesBucket)
            .remove(deletedImages.map((image) => image.storage_path));

        if (removalError) {
            return { error: 'removing failed: ' + removalError.message };
        }
    }

    if (deletedImages?.length !== images.length) return { error: 'Images changed during deletion' };

    return { error: null };
};
