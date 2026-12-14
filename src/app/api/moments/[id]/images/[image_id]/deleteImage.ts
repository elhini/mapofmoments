import { momentImagesBucket } from '@/constants/buckets';
import { getSupabaseServiceClient } from '@/app/api/getSupabaseServiceClient';
import { isOwnedImagePath } from '@/app/api/moments/[id]/images/isOwnedImagePath';

export const deleteImage = async (imageId: string, userId: string, momentId: string) => {
    const supabase = getSupabaseServiceClient();

    const { data: image, error: selectionError } = await supabase
        .from('moment_images')
        .select('storage_path')
        .eq('id', imageId)
        .eq('user_id', userId)
        .eq('moment_id', momentId)
        .maybeSingle();

    if (selectionError) {
        return { error: 'selection failed: ' + selectionError.message, status: 500 };
    }
    if (!image) return { error: 'Image not found', status: 404 };
    if (!isOwnedImagePath(image.storage_path, userId, momentId)) {
        return { error: 'Invalid image storage path', status: 500 };
    }

    const { data: deletedImage, error: deletionError } = await supabase
        .from('moment_images')
        .delete()
        .eq('id', imageId)
        .eq('user_id', userId)
        .eq('moment_id', momentId)
        .eq('storage_path', image.storage_path)
        .select('storage_path')
        .maybeSingle();

    if (deletionError) {
        return { error: 'deletion failed: ' + deletionError.message, status: 500 };
    }

    if (!deletedImage) return { error: 'Image not found', status: 404 };

    const { error: removalError } = await supabase.storage
        .from(momentImagesBucket)
        .remove([deletedImage.storage_path]);

    if (removalError) {
        return { error: 'removing failed: ' + removalError.message, status: 500 };
    }

    return { error: null, status: 200 };
};
