import { getSupabaseServiceClient } from '@/app/api/getSupabaseServiceClient';

export const getOwnedMoment = async (momentId: string, userId: string) => {
    const supabase = getSupabaseServiceClient();

    return supabase
        .from('moments')
        .select('id')
        .eq('id', momentId)
        .eq('user_id', userId)
        .maybeSingle();
};
