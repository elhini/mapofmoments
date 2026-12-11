export const isOwnedImagePath = (
    storagePath: unknown,
    userId: string,
    momentId: string,
): storagePath is string => {
    const prefix = `${userId}/${momentId}/`;
    if (typeof storagePath !== 'string' || !storagePath.startsWith(prefix)) return false;

    // Uploads generate a single filename; reject nested or encoded paths from untrusted rows.
    return /^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(storagePath.slice(prefix.length));
};
