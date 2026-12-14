// @vitest-environment node

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import sharp from 'sharp';

import { getCurrentUser } from '@/app/api/authUtils';
import { getSupabaseServiceClient } from '@/app/api/getSupabaseServiceClient';
import { DELETE as deleteMoment } from '@/app/api/moments/[id]/route';
import { POST as uploadImage } from '@/app/api/moments/[id]/images/route';
import { DELETE as deleteImage } from '@/app/api/moments/[id]/images/[image_id]/route';
import { deleteImages } from '@/app/api/moments/[id]/images/[image_id]/deleteImages';

vi.mock('@/app/api/authUtils', () => ({ getCurrentUser: vi.fn() }));
vi.mock('@/app/api/getSupabaseServiceClient', () => ({ getSupabaseServiceClient: vi.fn() }));

type Row = {
    id: string;
    user_id: string;
    moment_id?: string;
    storage_path?: string;
};
type Table = 'moments' | 'moment_images';
type Operation = 'select' | 'delete' | 'insert';

function createDatabase() {
    const rows: Record<Table, Row[]> = {
        moments: [
            { id: 'my-moment', user_id: 'me' },
            { id: 'my-other-moment', user_id: 'me' },
            { id: 'their-moment', user_id: 'them' },
        ],
        moment_images: [
            {
                id: 'my-image',
                user_id: 'me',
                moment_id: 'my-moment',
                storage_path: 'me/my-moment/image.png',
            },
            {
                id: 'their-image',
                user_id: 'them',
                moment_id: 'their-moment',
                storage_path: 'them/their-moment/image.png',
            },
        ],
    };
    const failures: Partial<Record<Table, Operation>> = {};
    const storage = {
        upload: vi.fn().mockResolvedValue({ error: null }),
        remove: vi.fn().mockResolvedValue({ error: null }),
    };

    // Apply query filters to rows so tests verify authorization effects, not call order.
    class Query {
        private operation: Operation = 'select';
        private filters: ((row: Row) => boolean)[] = [];
        private inserted: Row | undefined;
        private countRequested = false;

        constructor(private table: Table) {}

        select(_columns?: string, options?: { count?: string }) {
            this.countRequested = !!options?.count;
            return this;
        }

        eq(column: keyof Row, value: unknown) {
            this.filters.push((row) => row[column] === value);
            return this;
        }

        in(column: keyof Row, values: unknown[]) {
            this.filters.push((row) => values.includes(row[column]));
            return this;
        }

        delete() {
            this.operation = 'delete';
            return this;
        }

        insert(row: Omit<Row, 'id'>) {
            this.operation = 'insert';
            this.inserted = { ...row, id: 'new-image' };
            return this;
        }

        private execute(single = false, allowMissing = false) {
            if (failures[this.table] === this.operation) {
                return { data: null, error: { message: 'Database unavailable' }, count: null };
            }
            let matched = rows[this.table].filter((row) =>
                this.filters.every((filter) => filter(row)),
            );
            if (this.operation === 'insert' && this.inserted) {
                rows[this.table].push(this.inserted);
                matched = [this.inserted];
            }
            if (this.operation === 'delete') {
                rows[this.table] = rows[this.table].filter((row) => !matched.includes(row));
            }
            if (single && matched.length !== 1 && !(allowMissing && matched.length === 0)) {
                return { data: null, error: { message: 'Expected one row' }, count: null };
            }
            return {
                data: single ? matched[0] || null : matched,
                error: null,
                count: this.countRequested ? matched.length : null,
            };
        }

        single() {
            return Promise.resolve(this.execute(true));
        }

        maybeSingle() {
            return Promise.resolve(this.execute(true, true));
        }

        then(resolve: (result: ReturnType<Query['execute']>) => unknown) {
            return Promise.resolve(this.execute()).then(resolve);
        }
    }

    return {
        rows,
        failures,
        storage,
        client: { from: (table: Table) => new Query(table), storage: { from: () => storage } },
    };
}

let db: ReturnType<typeof createDatabase>;
let png: Buffer;

beforeAll(async () => {
    png = await sharp({ create: { width: 1, height: 1, channels: 3, background: '#ffffff' } })
        .png()
        .toBuffer();
});

beforeEach(() => {
    vi.clearAllMocks();
    db = createDatabase();
    vi.mocked(getSupabaseServiceClient).mockReturnValue(
        db.client as unknown as ReturnType<typeof getSupabaseServiceClient>,
    );
    vi.mocked(getCurrentUser).mockResolvedValue({ id: 'me' } as Awaited<
        ReturnType<typeof getCurrentUser>
    >);
});

const momentParams = (id: string) => ({ params: Promise.resolve({ id }) });
const imageParams = (id: string, image_id: string) => ({
    params: Promise.resolve({ id, image_id }),
});
const deleteRequest = () =>
    new NextRequest('https://example.test/api/moments/my-moment', { method: 'DELETE' });
const uploadRequest = () => {
    const body = new FormData();
    body.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'image.png');
    return new NextRequest('https://example.test/api/moments/my-moment/images', {
        method: 'POST',
        body,
    });
};

describe('image deletion authorization', () => {
    it.each([
        ['my-moment', 'their-image'],
        ['their-moment', 'their-image'],
        ['my-other-moment', 'my-image'],
        ['my-moment', 'missing-image'],
    ])('rejects image %s/%s without deleting rows or files', async (momentId, imageId) => {
        const response = await deleteImage(deleteRequest(), imageParams(momentId, imageId));

        expect(response.status).toBe(404);
        expect(db.rows.moment_images.map((row) => row.id)).toEqual(['my-image', 'their-image']);
        expect(db.storage.remove).not.toHaveBeenCalled();
    });

    it('deletes an owned image from its actual parent moment', async () => {
        const response = await deleteImage(deleteRequest(), imageParams('my-moment', 'my-image'));

        expect(response.status).toBe(200);
        expect(db.rows.moment_images.map((row) => row.id)).toEqual(['their-image']);
        expect(db.storage.remove).toHaveBeenCalledExactlyOnceWith(['me/my-moment/image.png']);
    });

    it('never sends foreign files to Storage during bulk deletion', async () => {
        await deleteImages('their-moment', 'me');

        expect(db.rows.moment_images).toHaveLength(2);
        expect(db.storage.remove).not.toHaveBeenCalled();
    });

    it('removes only files whose owned database rows were actually deleted', async () => {
        db.rows.moment_images[1].moment_id = 'my-moment';

        await deleteImages('my-moment', 'me');

        expect(db.rows.moment_images.map((row) => row.id)).toEqual(['their-image']);
        expect(db.storage.remove).toHaveBeenCalledExactlyOnceWith(['me/my-moment/image.png']);
    });

    it('does not remove files if the database deletion fails', async () => {
        db.failures.moment_images = 'delete';

        const response = await deleteImage(deleteRequest(), imageParams('my-moment', 'my-image'));

        expect(response.status).toBe(500);
        expect(db.rows.moment_images).toHaveLength(2);
        expect(db.storage.remove).not.toHaveBeenCalled();
    });

    it.each([
        'them/their-moment/image.png',
        'me/my-other-moment/image.png',
        'me/my-moment/../../their-moment/image.png',
        'me/my-moment/%2e%2e%2fimage.png',
    ])('does not trust an owned row with storage path %s', async (storagePath) => {
        db.rows.moment_images[0].storage_path = storagePath;

        const response = await deleteImage(deleteRequest(), imageParams('my-moment', 'my-image'));

        expect(response.status).toBe(500);
        expect(db.rows.moment_images.map((row) => row.id)).toEqual(['my-image', 'their-image']);
        expect(db.storage.remove).not.toHaveBeenCalled();
    });

    it('keeps every image and the parent moment when a path fails validation', async () => {
        db.rows.moment_images.push({
            id: 'legacy-image',
            user_id: 'me',
            moment_id: 'my-moment',
            storage_path: 'legacy/image.png',
        });

        const response = await deleteMoment(deleteRequest(), momentParams('my-moment'));

        expect(response.status).toBe(500);
        expect(db.rows.moment_images.map((row) => row.id)).toEqual([
            'my-image',
            'their-image',
            'legacy-image',
        ]);
        expect(db.rows.moments.map((row) => row.id)).toContain('my-moment');
        expect(db.storage.remove).not.toHaveBeenCalled();
    });
});

describe('moment deletion authorization', () => {
    it.each(['their-moment', 'missing-moment'])(
        'rejects deletion of %s before touching images',
        async (momentId) => {
            const response = await deleteMoment(deleteRequest(), momentParams(momentId));

            expect(response.status).toBe(404);
            expect(db.rows.moments).toHaveLength(3);
            expect(db.rows.moment_images).toHaveLength(2);
            expect(db.storage.remove).not.toHaveBeenCalled();
        },
    );

    it('can delete an owned moment and its images', async () => {
        const response = await deleteMoment(deleteRequest(), momentParams('my-moment'));

        expect(response.status).toBe(200);
        expect(db.rows.moments.map((row) => row.id)).toEqual(['my-other-moment', 'their-moment']);
        expect(db.rows.moment_images.map((row) => row.id)).toEqual(['their-image']);
        expect(db.storage.remove).toHaveBeenCalledExactlyOnceWith(['me/my-moment/image.png']);
    });
});

describe('image upload authorization', () => {
    it.each(['their-moment', 'missing-moment'])(
        'rejects uploads to %s before reading the file',
        async (momentId) => {
            const request = uploadRequest();
            const readBody = vi.spyOn(request, 'formData');

            const response = await uploadImage(request, momentParams(momentId));

            expect(response.status).toBe(404);
            expect(readBody).not.toHaveBeenCalled();
            expect(db.rows.moment_images).toHaveLength(2);
            expect(db.storage.upload).not.toHaveBeenCalled();
        },
    );

    it('can upload an image to an owned moment', async () => {
        const response = await uploadImage(uploadRequest(), momentParams('my-moment'));

        expect(response.status).toBe(200);
        expect(db.rows.moment_images).toHaveLength(3);
        expect(db.rows.moment_images[2]).toMatchObject({ user_id: 'me', moment_id: 'my-moment' });
        expect(db.storage.upload).toHaveBeenCalledOnce();
        expect(db.storage.upload.mock.calls[0][0]).toMatch(/^me\/my-moment\/.+\.png$/);
    });

    it.each(['moments', 'moment_images'] as const)(
        'rejects uploads when %s cannot be checked',
        async (table) => {
            db.failures[table] = 'select';

            const response = await uploadImage(uploadRequest(), momentParams('my-moment'));

            expect(response.status).toBe(500);
            expect(db.rows.moment_images).toHaveLength(2);
            expect(db.storage.upload).not.toHaveBeenCalled();
        },
    );
});

describe('missing authenticated user', () => {
    it.each(['delete image', 'delete moment', 'upload image'])(
        'rejects %s without side effects',
        async (operation) => {
            vi.mocked(getCurrentUser).mockResolvedValue(
                {} as Awaited<ReturnType<typeof getCurrentUser>>,
            );

            const response =
                operation === 'delete image'
                    ? await deleteImage(deleteRequest(), imageParams('my-moment', 'my-image'))
                    : operation === 'delete moment'
                      ? await deleteMoment(deleteRequest(), momentParams('my-moment'))
                      : await uploadImage(uploadRequest(), momentParams('my-moment'));

            expect(response.status).toBe(401);
            expect(db.rows.moment_images).toHaveLength(2);
            expect(db.rows.moments).toHaveLength(3);
            expect(db.storage.upload).not.toHaveBeenCalled();
            expect(db.storage.remove).not.toHaveBeenCalled();
        },
    );
});
