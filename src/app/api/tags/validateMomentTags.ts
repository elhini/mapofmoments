import type { SupabaseClient } from '@supabase/supabase-js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isMomentTag(tag: unknown): tag is { name: string; id?: string | null } {
    if (
        typeof tag !== 'object' ||
        tag === null ||
        !('name' in tag) ||
        typeof tag.name !== 'string'
    ) {
        return false;
    }

    const id = 'id' in tag ? tag.id : undefined;
    return id == null || id === '' || (typeof id === 'string' && uuid.test(id));
}

export async function validateMomentTags(supabase: SupabaseClient, userId: string, tags: unknown) {
    if (!Array.isArray(tags) || !tags.every(isMomentTag)) {
        return { message: 'Invalid tags', status: 400 };
    }

    const existingIds = tags.flatMap(({ id }) => (id ? [id.toLowerCase()] : []));
    if (!existingIds.length) return null;
    if (new Set(existingIds).size !== existingIds.length) {
        return { message: 'Duplicate tags', status: 400 };
    }

    const { data, error } = await supabase
        .from('tags')
        .select('id')
        .eq('user_id', userId)
        .in('id', existingIds);

    if (error) return { message: 'Could not verify tags', status: 500 };
    if (data?.length !== existingIds.length) return { message: 'Tag not found', status: 404 };

    return null;
}
