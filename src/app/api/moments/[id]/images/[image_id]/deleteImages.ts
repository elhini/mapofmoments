import { momentImagesBucket } from '@/constants/buckets';
import { getSupabaseServiceClient } from '@/app/api/getSupabaseServiceClient';
import { isOwnedImagePath } from '@/app/api/moments/[id]/images/isOwnedImagePath';

export const deleteImages = async (momentId: string, userId: string) => {
    const supabase = getSupabaseServiceClient();

    const { data: images, error: deletionError } = await supabase
        .from('moment_images')
        .delete()
        .eq('moment_id', momentId)
        .eq('user_id', userId)
        .select('storage_path');

    if (deletionError) {
        return { error: 'deletion failed: ' + deletionError.message };
    }

    if (!images?.length) return { error: null };

    if (!images.every((image) => isOwnedImagePath(image.storage_path, userId, momentId))) {
        return { error: 'Invalid image storage path' };
    }

    const { error: removalError } = await supabase.storage
        .from(momentImagesBucket)
        .remove(images.map((image) => image.storage_path));

    if (removalError) {
        return { error: 'removing failed: ' + removalError.message };
    }

    return { error: null };
};
