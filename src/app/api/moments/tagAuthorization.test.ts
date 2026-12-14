// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';

import { getCurrentUser } from '@/app/api/authUtils';
import { getSupabaseServiceClient } from '@/app/api/getSupabaseServiceClient';
import { POST as createMoment } from '@/app/api/moments/route';
import { PUT as updateMoment } from '@/app/api/moments/[id]/route';

vi.mock('@/app/api/authUtils', () => ({ getCurrentUser: vi.fn() }));
vi.mock('@/app/api/getSupabaseServiceClient', () => ({ getSupabaseServiceClient: vi.fn() }));

const userId = 'c662258e-3c94-4f06-9862-48958ba99baa';
const momentId = '6b806e18-9a65-4977-b026-c885295a7f11';
const ownTag = { id: '508a0237-b818-45c5-af75-5490652641c7', name: 'Trip' };
const unavailableTag = { id: 'fb6dca3f-dbc6-4daa-82bd-0689013cba4b', name: 'Museum' };
const newTag = { id: 'c1ff0358-8730-40b7-843a-81a09f01954d', name: 'Walk' };
const fetchDatabase = vi.fn<typeof fetch>();

beforeEach(() => {
    fetchDatabase.mockReset();
    vi.mocked(getSupabaseServiceClient).mockReturnValue(
        createClient('https://database.example', 'fixture-key', {
            auth: { persistSession: false },
            global: { fetch: fetchDatabase },
        }),
    );
    vi.mocked(getCurrentUser).mockResolvedValue({ id: userId } as Awaited<
        ReturnType<typeof getCurrentUser>
    >);
});

describe.each(['POST', 'PUT'] as const)('%s /api/moments tag authorization', (method) => {
    const saveMoment = (tags: unknown) => {
        const path = method === 'POST' ? '/api/moments' : `/api/moments/${momentId}`;
        const request = new NextRequest(`http://localhost${path}`, {
            method,
            body: JSON.stringify({ title: 'Weekend', location: { coordinates: [23, 45] }, tags }),
        });
        return method === 'POST'
            ? createMoment(request)
            : updateMoment(request, { params: Promise.resolve({ id: momentId }) });
    };

    it('checks every existing tag and makes no writes if one is unavailable', async () => {
        fetchDatabase.mockResolvedValueOnce(Response.json([{ id: ownTag.id }]));

        const response = await saveMoment([ownTag, unavailableTag, { name: newTag.name }]);

        expect(response.status).toBe(404);
        expect(await response.json()).toEqual({ error: 'Tag not found' });
        expect(fetchDatabase).toHaveBeenCalledTimes(1);
        const [requestUrl, options] = fetchDatabase.mock.calls[0];
        const url = new URL(String(requestUrl));
        expect(url.pathname).toBe('/rest/v1/tags');
        expect(url.searchParams.get('user_id')).toBe(`eq.${userId}`);
        expect(url.searchParams.get('id')).toBe(`in.(${ownTag.id},${unavailableTag.id})`);
        expect(options?.method).toBe('GET');
    });

    it('makes no writes if the ownership query fails', async () => {
        fetchDatabase.mockResolvedValueOnce(
            Response.json({ message: 'Database error' }, { status: 500 }),
        );

        expect((await saveMoment([ownTag])).status).toBe(500);
        expect(fetchDatabase).toHaveBeenCalledTimes(1);
        expect(fetchDatabase.mock.calls[0][1]?.method).toBe('GET');
    });

    it.each([
        ['missing tags', undefined],
        ['invalid tag ID', [{ id: 'not-a-uuid', name: ownTag.name }]],
        ['duplicate tag IDs', [ownTag, { ...ownTag, id: ownTag.id.toUpperCase() }]],
    ])('rejects %s before querying the database', async (_label, tags) => {
        expect((await saveMoment(tags)).status).toBe(400);
        expect(fetchDatabase).not.toHaveBeenCalled();
    });

    it('requires an authenticated user before querying the database', async () => {
        vi.mocked(getCurrentUser).mockResolvedValue(
            {} as Awaited<ReturnType<typeof getCurrentUser>>,
        );

        expect((await saveMoment([ownTag])).status).toBe(401);
        expect(fetchDatabase).not.toHaveBeenCalled();
    });

    it('saves an empty tag list without an ownership query', async () => {
        fetchDatabase
            .mockResolvedValueOnce(Response.json({ id: momentId, title: 'Weekend' }))
            .mockResolvedValueOnce(Response.json([], { status: 201 }))
            .mockResolvedValueOnce(new Response(null, { status: 204 }))
            .mockResolvedValueOnce(Response.json([], { status: 201 }));

        const response = await saveMoment([]);

        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({ tags: [] });
        expect(fetchDatabase.mock.calls.map(([, options]) => options?.method)).not.toContain('GET');
        expect(new URL(String(fetchDatabase.mock.calls[2][0])).searchParams.get('moment_id')).toBe(
            `eq.${momentId}`,
        );
    });

    it('saves a moment with an owned tag and a new tag', async () => {
        fetchDatabase
            .mockResolvedValueOnce(Response.json([{ id: ownTag.id }]))
            .mockResolvedValueOnce(Response.json({ id: momentId, title: 'Weekend' }))
            .mockResolvedValueOnce(Response.json([newTag], { status: 201 }))
            .mockResolvedValueOnce(new Response(null, { status: 204 }))
            .mockResolvedValueOnce(Response.json([], { status: 201 }));

        const response = await saveMoment([ownTag, { id: '', name: newTag.name }]);

        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({ tags: [ownTag, newTag] });
        expect(fetchDatabase.mock.calls.map(([, options]) => options?.method)).toEqual([
            'GET',
            method === 'POST' ? 'POST' : 'PATCH',
            'POST',
            'DELETE',
            'POST',
        ]);
        expect(JSON.parse(String(fetchDatabase.mock.calls[2][1]?.body))).toEqual([
            { user_id: userId, name: newTag.name },
        ]);
        expect(JSON.parse(String(fetchDatabase.mock.calls[4][1]?.body))).toEqual([
            { moment_id: momentId, tag_id: ownTag.id },
            { moment_id: momentId, tag_id: newTag.id },
        ]);
    });
});
