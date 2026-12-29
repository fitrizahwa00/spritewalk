import crypto from 'node:crypto';
import { del, list, put } from '@vercel/blob';
import { metric } from '@vercel/functions';

const ID_PATTERN = /^[A-Za-z0-9_-]{4,32}$/;
const MAX_PAYLOAD_BYTES = 4 * 1024 * 1024; // 4 MB safety limit (below 4.5 MB function limit)

function makeShortId() {
  return crypto.randomBytes(6).toString('base64url').replace(/[-_]/g, 'x').slice(0, 8);
}

function makeDeleteToken() {
  return crypto.randomBytes(18).toString('base64url');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function POST(request) {
  const startedAt = performance.now();
  try {
    const rawBody = await request.text();
    if (!rawBody || rawBody.length > MAX_PAYLOAD_BYTES) {
      metric('showcase.created', 1, { outcome: 'invalid_size' });
      return Response.json(
        { error: 'Showcase payload is empty or exceeds the 4 MB cloud limit.' },
        { status: 413 }
      );
    }

    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      metric('showcase.created', 1, { outcome: 'invalid_json' });
      return Response.json({ error: 'Invalid JSON payload.' }, { status: 400 });
    }

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.atlasDataUrl !== 'string' ||
      !Array.isArray(parsed.clips) ||
      parsed.clips.length === 0
    ) {
      metric('showcase.created', 1, { outcome: 'invalid_schema' });
      return Response.json({ error: 'Invalid showcase bundle structure.' }, { status: 400 });
    }

    const id = makeShortId();
    const deleteToken = makeDeleteToken();
    const deleteTokenHash = hashToken(deleteToken);
    const pathname = `showcases/${id}.json`;

    const storedPayload = JSON.stringify({
      ...parsed,
      _deleteTokenHash: deleteTokenHash,
    });

    const blob = await put(pathname, storedPayload, {
      access: 'public',
      addRandomSuffix: false,
      contentType: 'application/json',
      cacheControlMaxAge: 31536000,
    });

    metric('showcase.created', 1, { outcome: 'success' });
    return Response.json(
      {
        id,
        deleteToken,
        blobUrl: blob.url,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[api/showcase POST] failed:', err);
    metric('showcase.created', 1, { outcome: 'error' });
    return Response.json(
      { error: 'Failed to save showcase to cloud storage.' },
      { status: 500 }
    );
  } finally {
    metric('showcase.create_duration_ms', performance.now() - startedAt);
  }
}

export async function GET(request) {
  const startedAt = performance.now();
  try {
    const url = new URL(request.url);
    const id = url.searchParams.get('id')?.trim() ?? '';

    if (!ID_PATTERN.test(id)) {
      metric('showcase.fetched', 1, { outcome: 'invalid_id' });
      return Response.json({ error: 'Invalid showcase ID.' }, { status: 400 });
    }

    const pathname = `showcases/${id}.json`;
    const { blobs } = await list({ prefix: pathname, limit: 5 });
    const match = blobs.find((b) => b.pathname === pathname);

    if (!match) {
      metric('showcase.fetched', 1, { outcome: 'not_found' });
      return Response.json({ error: 'Showcase not found.' }, { status: 404 });
    }

    const blobRes = await fetch(match.url);
    if (!blobRes.ok) {
      metric('showcase.fetched', 1, { outcome: 'blob_error' });
      return Response.json({ error: 'Failed to read showcase data.' }, { status: 502 });
    }

    const data = await blobRes.json();
    if (data && typeof data === 'object' && '_deleteTokenHash' in data) {
      delete data._deleteTokenHash;
    }

    metric('showcase.fetched', 1, { outcome: 'success' });
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=3600, s-maxage=86400',
      },
    });
  } catch (err) {
    console.error('[api/showcase GET] failed:', err);
    metric('showcase.fetched', 1, { outcome: 'error' });
    return Response.json(
      { error: 'Failed to load showcase from cloud storage.' },
      { status: 500 }
    );
  } finally {
    metric('showcase.fetch_duration_ms', performance.now() - startedAt);
  }
}

export async function DELETE(request) {
  const startedAt = performance.now();
  try {
    const url = new URL(request.url);
    const id = url.searchParams.get('id')?.trim() ?? '';
    const token =
      request.headers.get('x-delete-token')?.trim() ??
      url.searchParams.get('token')?.trim() ??
      '';

    if (!ID_PATTERN.test(id) || !token) {
      metric('showcase.deleted', 1, { outcome: 'invalid_request' });
      return Response.json({ error: 'Missing showcase ID or delete token.' }, { status: 400 });
    }

    const pathname = `showcases/${id}.json`;
    const { blobs } = await list({ prefix: pathname, limit: 5 });
    const match = blobs.find((b) => b.pathname === pathname);

    if (!match) {
      metric('showcase.deleted', 1, { outcome: 'not_found' });
      return Response.json({ ok: true, alreadyDeleted: true }, { status: 200 });
    }

    const blobRes = await fetch(match.url);
    if (!blobRes.ok) {
      metric('showcase.deleted', 1, { outcome: 'blob_error' });
      return Response.json({ error: 'Failed to verify showcase ownership.' }, { status: 502 });
    }

    const data = await blobRes.json();
    const expectedHash = typeof data?._deleteTokenHash === 'string' ? data._deleteTokenHash : '';
    const providedHash = hashToken(token);

    if (!expectedHash || expectedHash !== providedHash) {
      metric('showcase.deleted', 1, { outcome: 'unauthorized' });
      return Response.json({ error: 'Unauthorized delete token.' }, { status: 403 });
    }

    await del(match.url);
    metric('showcase.deleted', 1, { outcome: 'success' });
    return Response.json({ ok: true, deletedId: id }, { status: 200 });
  } catch (err) {
    console.error('[api/showcase DELETE] failed:', err);
    metric('showcase.deleted', 1, { outcome: 'error' });
    return Response.json(
      { error: 'Failed to delete showcase from cloud storage.' },
      { status: 500 }
    );
  } finally {
    metric('showcase.delete_duration_ms', performance.now() - startedAt);
  }
}
