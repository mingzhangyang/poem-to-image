import { MAX_PROJECT_BYTES, PROJECT_ASSET_ID, PROJECT_ID, type ProjectAssetRange } from '../../src/cloudProjectBundle';
import { bodyErrorResponse, applySecurityHeaders, jsonResponse, methodNotAllowed, readBoundedBytes } from '../http';
import { consumeRateLimit } from '../db/rateLimits';
import { logError } from '../observability';
import { accountClosingResponse, isAccountClosingError } from '../accountClosure';
import { cleanupProjectGarbage } from './cleanup';
import { validateProjectBundle } from './validation';
import { hasPrivateBudget, privateBudgetRejection, privateBudgetResponse, readPrivateBudgets, readPrivateBudgetUsage, type PrivateBudgetSettings, type PrivateBudgets } from './budgets';
import {
  abandonSnapshot, commitSnapshot, deleteProject, deleteProjectVersion, getProject, getProjectUsage,
  getProjectVersion, getReservationStatus, listProjects, listProjectVersions,
  projectMetadata, reserveSnapshot, snapshotKey, type ProjectCandidate,
} from './store';

const ROOT = '/api/me/projects';
const notFound = () => jsonResponse({ code: 'PROJECT_NOT_FOUND', error: 'Project not found.' }, 404);
const conflict = () => jsonResponse({ code: 'PROJECT_CONFLICT', error: 'Project revision changed or is busy.' }, 409);
const unavailable = () => jsonResponse({ code: 'PROJECT_STORAGE_UNAVAILABLE', error: 'Private project storage is temporarily unavailable.' }, 503);
const invalid = (code = 'INVALID_PROJECT_REQUEST') => jsonResponse({ code, error: 'Invalid private project request.' }, 400);

function revision(value: string | null, allowZero = false): number | null {
  if (value === null || !/^(0|[1-9][0-9]{0,9})$/.test(value)) return null;
  const n = Number(value);
  return n <= 2_147_483_646 && n >= (allowZero ? 0 : 1) ? n : null;
}

async function cleanupOwner(db: D1Database, bucket: R2Bucket, userId: string) {
  try {
    await cleanupProjectGarbage(db, bucket, userId);
  } catch (error) {
    logError('private_projects.cleanup_failed', error);
  }
}

async function saveProject(request: Request, db: D1Database, bucket: R2Bucket, userId: string, projectId: string, settings: PrivateBudgetSettings): Promise<Response> {
  const baseRevision = revision(request.headers.get('X-Project-Revision'), true);
  if (baseRevision === null || request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/octet-stream') {
    return invalid();
  }
  let bytes: Uint8Array;
  try {
    bytes = await readBoundedBytes(request, MAX_PROJECT_BYTES);
  } catch (error) {
    return bodyErrorResponse(error) ?? invalid();
  }
  return persistSnapshot(db, bucket, userId, projectId, baseRevision, bytes, settings);
}

async function persistSnapshot(db: D1Database, bucket: R2Bucket, userId: string, projectId: string,
  baseRevision: number, bytes: Uint8Array, settings: PrivateBudgetSettings, sourceRevision?: number, expectedDigest?: string): Promise<Response> {
  let parsed: ReturnType<typeof validateProjectBundle>;
  try {
    parsed = validateProjectBundle(bytes);
  } catch {
    return invalid('INVALID_PROJECT_BUNDLE');
  }
  // readBoundedBytes owns a freshly allocated ArrayBuffer.
  const hash = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  const digest = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
  if (expectedDigest !== undefined && digest !== expectedDigest) return unavailable();
  const c: ProjectCandidate = {
    userId, projectId, baseRevision, byteSize: bytes.byteLength,
    objectId: crypto.randomUUID(), title: parsed.manifest.title, digest, assetIndex: parsed.assetIndex, sourceRevision,
  };
  const replay = async () => {
    const head = await getProject(db, userId, projectId);
    if (head && !head.deleted_at && head.snapshot_id && head.revision === baseRevision + 1 && head.digest === digest
      && (sourceRevision === undefined || head.restored_from_revision === sourceRevision)) {
      return jsonResponse({ project: projectMetadata(head), replayed: true });
    }
    return null;
  };
  const prior = await replay();
  if (prior) return prior;
  // An exact committed replay needs no new capacity, even during a pause.
  let budget: PrivateBudgets;
  try {
    budget = readPrivateBudgets(settings);
  } catch (error) {
    logError('private.budget_config_invalid', error);
    return privateBudgetResponse('PROJECT_SITE_BUDGET_UNAVAILABLE');
  }
  if (budget.paused) return privateBudgetResponse('PROJECT_SITE_WRITE_PAUSED');
  await cleanupOwner(db, bucket, userId);
  let reserved: boolean;
  try {
    reserved = await reserveSnapshot(db, c, budget);
  } catch (error) {
    if (isAccountClosingError(error)) return accountClosingResponse();
    logError('private.reservation_failed', error);
    return hasPrivateBudget(budget) ? privateBudgetResponse('PROJECT_SITE_BUDGET_UNAVAILABLE') : unavailable();
  }
  if (!reserved) {
    const duplicate = await replay();
    if (duplicate) return duplicate;
    const { revisionMatches, saveAllowed, usage } = await getReservationStatus(db, c);
    if (!revisionMatches) return conflict();
    if (usage.cleanupBytes) return unavailable();
    if (hasPrivateBudget(budget)) {
      try {
        const code = privateBudgetRejection(budget, await readPrivateBudgetUsage(db), c.byteSize);
        if (code) return privateBudgetResponse(code);
      } catch (error) {
        logError('private.budget_read_failed', error);
        return privateBudgetResponse('PROJECT_SITE_BUDGET_UNAVAILABLE');
      }
    }
    // The winning request may have finished before this diagnostic read.
    // If quota now permits the operation, report contention, not exhaustion.
    if (usage.reservedBytes || saveAllowed) return conflict();
    return jsonResponse({ code: 'PROJECT_QUOTA_EXCEEDED', error: 'Private project quota exceeded.', usage }, 409);
  }

  try {
    const object = await bucket.put(snapshotKey(c.objectId), bytes, {
      httpMetadata: { contentType: 'application/octet-stream', cacheControl: 'no-store' },
    });
    if (!object || object.size !== c.byteSize) throw new Error('Private snapshot size mismatch.');
    if (!await commitSnapshot(db, c)) {
      const duplicate = await replay();
      if (duplicate) return duplicate;
      await abandonSnapshot(db, c.objectId);
      await cleanupOwner(db, bucket, userId);
      return conflict();
    }
    // Failure to collect the old immutable object must not report a failed save.
    await cleanupOwner(db, bucket, userId);
    const head = await getProject(db, userId, projectId);
    if (!head || head.snapshot_id !== c.objectId || head.deleted_at) return conflict();
    return jsonResponse({ project: projectMetadata(head), replayed: false }, baseRevision === 0 ? 201 : 200);
  } catch (error) {
    logError('private_projects.save_failed', error);
    // If commit was ambiguous, abandon is a no-op for a canonical object.
    try {
      await abandonSnapshot(db, c.objectId);
      await cleanupOwner(db, bucket, userId);
    } catch (cleanupError) {
      logError('private_projects.abandon_failed', cleanupError);
    }
    return isAccountClosingError(error) ? accountClosingResponse() : unavailable();
  }
}

async function readSnapshot(request: Request, db: D1Database, bucket: R2Bucket, userId: string, projectId: string, assetId?: string, version?: number): Promise<Response> {
  const expected = version ?? revision(new URL(request.url).searchParams.get('revision'));
  if (expected === null) return invalid();
  const head = version === undefined ? await getProject(db, userId, projectId) : await getProjectVersion(db, userId, projectId, version);
  if (!head || head.deleted_at) return notFound();
  if (head.revision !== expected) return conflict();
  if (!head.snapshot_id || !head.asset_index) return unavailable();
  let range: ProjectAssetRange | undefined;
  if (assetId !== undefined) {
    const index = JSON.parse(head.asset_index) as Record<string, ProjectAssetRange>;
    if (!Object.hasOwn(index, assetId)) return notFound();
    range = index[assetId];
  }
  const object = await bucket.get(snapshotKey(head.snapshot_id), range ? { range: { offset: range.offset, length: range.bytes } } : undefined);
  if (!object) {
    // A concurrent delete/replacement may have retired the old object.
    if (version !== undefined) return await getProjectVersion(db, userId, projectId, version) ? unavailable() : notFound();
    const current = await getProject(db, userId, projectId);
    return !current || current.deleted_at ? notFound() : current.revision !== expected ? conflict() : unavailable();
  }
  const headers = new Headers({
    'Content-Type': range?.mime ?? 'application/octet-stream',
    'Content-Length': String(range?.bytes ?? head.byte_size),
    'Cache-Control': 'private, no-store',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Project-Revision': String(expected),
  });
  if (!range) headers.set('Content-Disposition', 'attachment; filename="project.inkpoem"');
  return applySecurityHeaders(new Response(object.body, { headers }), { noStore: true });
}

async function restoreVersion(request: Request, db: D1Database, bucket: R2Bucket, userId: string, id: string, version: number, settings: PrivateBudgetSettings): Promise<Response> {
  const base = revision(request.headers.get('X-Project-Revision'));
  if (base === null || version >= base) return invalid();
  const checkHead = async (): Promise<Response | null> => {
    const head = await getProject(db, userId, id);
    if (!head || head.deleted_at) return notFound();
    // The selected source may have been evicted by the successful restore itself.
    if (head.revision === base + 1 && head.restored_from_revision === version) {
      return jsonResponse({ project: projectMetadata(head), replayed: true });
    }
    return head.revision !== base ? conflict() : null;
  };
  const initial = await checkHead();
  if (initial) return initial;
  const source = await getProjectVersion(db, userId, id, version);
  if (!source || source.is_current || !source.snapshot_id || !source.digest) {
    return (await checkHead()) ?? notFound();
  }
  const object = await bucket.get(snapshotKey(source.snapshot_id));
  if (!object) {
    // Read the source first, then the head: cleanup may have followed a concurrent restore.
    const retained = await getProjectVersion(db, userId, id, version);
    return (await checkHead()) ?? (retained ? unavailable() : notFound());
  }
  if (object.size !== source.byte_size || object.size > MAX_PROJECT_BYTES) {
    await object.body.cancel();
    return unavailable();
  }
  const bytes = new Uint8Array(await object.arrayBuffer());
  if (bytes.byteLength !== source.byte_size) return unavailable();
  // The reserve also checks that this source is still history. Once reserved,
  // deletion is blocked until the CAS commits or abandons the pending copy.
  return persistSnapshot(db, bucket, userId, id, base, bytes, settings, version, source.digest);
}

async function mutationLimit(db: D1Database, userId: string): Promise<Response | null> {
  const limit = await consumeRateLimit(db, 'private-project:' + userId, 12, 60);
  if (limit.allowed) return null;
  const response = jsonResponse({ code: 'RATE_LIMITED', error: 'Too many private project changes.' }, 429);
  response.headers.set('Retry-After', String(limit.retryAfterSeconds));
  return response;
}

async function routeVersions(request: Request, db: D1Database, bucket: R2Bucket, userId: string, id: string, path: string[], settings: PrivateBudgetSettings): Promise<Response> {
  if (path.length === 2) {
    if (request.method !== 'GET') return methodNotAllowed(['GET']);
    const versions = await listProjectVersions(db, userId, id);
    return versions.length ? jsonResponse({ versions }) : notFound();
  }
  const version = revision(path[2]);
  if (version === null) return notFound();
  if (path.length === 4 && path[3] === 'snapshot') {
    if (request.method !== 'GET') return methodNotAllowed(['GET']);
    return readSnapshot(request, db, bucket, userId, id, undefined, version);
  }
  if (path.length === 5 && path[3] === 'assets' && PROJECT_ASSET_ID.test(path[4])) {
    if (request.method !== 'GET') return methodNotAllowed(['GET']);
    return readSnapshot(request, db, bucket, userId, id, path[4], version);
  }
  if (path.length === 4 && path[3] === 'restore') {
    if (request.method !== 'POST') return methodNotAllowed(['POST']);
    const limited = await mutationLimit(db, userId);
    return limited ?? restoreVersion(request, db, bucket, userId, id, version, settings);
  }
  if (path.length !== 3) return notFound();
  if (request.method !== 'DELETE') return methodNotAllowed(['DELETE']);
  const limited = await mutationLimit(db, userId);
  if (limited) return limited;
  const expected = revision(request.headers.get('X-Project-Revision'));
  if (expected === null) return invalid();
  const head = await getProject(db, userId, id);
  if (!head || head.deleted_at) return notFound();
  if (head.revision !== expected || version === expected) return conflict();
  if (!await getProjectVersion(db, userId, id, version)) return notFound();
  if (!await deleteProjectVersion(db, userId, id, version, expected)) return conflict();
  await cleanupOwner(db, bucket, userId);
  return jsonResponse({ deleted: true });
}

/** Called only after the existing Clerk verification. No supplied user ID,
 * bucket key, upload URL or public share identifier can authorize a request.
 */
export async function routePrivateProjects(request: Request, db: D1Database, bucket: R2Bucket, userId: string, settings: PrivateBudgetSettings = {}): Promise<Response> {
  const pathname = new URL(request.url).pathname;
  if (pathname === ROOT) {
    if (request.method !== 'GET') return methodNotAllowed(['GET']);
    return jsonResponse({ projects: await listProjects(db, userId) });
  }
  if (pathname === ROOT + '/usage') {
    if (request.method !== 'GET') return methodNotAllowed(['GET']);
    return jsonResponse({ usage: await getProjectUsage(db, userId) });
  }
  const path = pathname.slice(ROOT.length + 1).split('/');
  const [id, action, assetId] = path;
  if (!PROJECT_ID.test(id) || path.length > 5) return notFound();
  if (action === 'versions') return routeVersions(request, db, bucket, userId, id, path, settings);
  if (path.length > 3) return notFound();
  if (action === 'snapshot' && path.length === 2) {
    if (request.method !== 'GET') return methodNotAllowed(['GET']);
    return readSnapshot(request, db, bucket, userId, id);
  }
  if (action === 'assets' && path.length === 3 && PROJECT_ASSET_ID.test(assetId)) {
    if (request.method !== 'GET') return methodNotAllowed(['GET']);
    return readSnapshot(request, db, bucket, userId, id, assetId);
  }
  if (path.length !== 1) return notFound();
  if (request.method === 'GET') {
    const row = await getProject(db, userId, id);
    return row && !row.deleted_at ? jsonResponse({ project: projectMetadata(row) }) : notFound();
  }
  if (request.method !== 'PUT' && request.method !== 'DELETE') return methodNotAllowed(['GET', 'PUT', 'DELETE']);
  const limited = await mutationLimit(db, userId);
  if (limited) return limited;
  if (request.method === 'PUT') return saveProject(request, db, bucket, userId, id, settings);
  const expected = revision(request.headers.get('X-Project-Revision'));
  if (expected === null) return invalid();
  const head = await getProject(db, userId, id);
  if (!head) return notFound();
  if (head.revision !== expected) return conflict();
  if (!head.deleted_at && !await deleteProject(db, userId, id, expected)) return conflict();
  await cleanupOwner(db, bucket, userId);
  return jsonResponse({ deleted: true });
}
