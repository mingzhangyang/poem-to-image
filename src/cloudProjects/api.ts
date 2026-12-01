import { MAX_PROJECT_BYTES, PROJECT_ID } from '../cloudProjectBundle';
import { abortable } from './codec';

const ROOT = '/api/me/projects';

export interface CloudProject {
  id: string;
  title: string;
  revision: number;
  byteSize: number;
  createdAt: string;
  updatedAt: string;
  hasThumbnail: boolean;
}

export interface CloudRequestOwner {
  getToken: () => Promise<string | null>;
  isCurrent: () => boolean;
  signal: AbortSignal;
}

export interface PendingProjectSave {
  id: string;
  baseRevision: number;
  title: string;
  bytes: Uint8Array<ArrayBuffer>;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function requireCloudOwner(owner: CloudRequestOwner) {
  if (!owner.isCurrent() || owner.signal.aborted) throw new Error('PROJECT_REQUEST_ABORTED');
}

export function parseCloudProject(value: unknown): CloudProject {
  if (!record(value) || typeof value.id !== 'string' || !PROJECT_ID.test(value.id)
    || typeof value.title !== 'string' || !value.title.trim() || value.title.length > 120
    || typeof value.revision !== 'number' || !Number.isSafeInteger(value.revision) || value.revision < 1
    || typeof value.byteSize !== 'number' || !Number.isSafeInteger(value.byteSize)
    || value.byteSize < 5 || value.byteSize > MAX_PROJECT_BYTES
    || typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt))
    || typeof value.updatedAt !== 'string' || !Number.isFinite(Date.parse(value.updatedAt))
    || typeof value.hasThumbnail !== 'boolean') throw new Error('INVALID_PROJECT_RESPONSE');
  return {
    id: value.id, title: value.title, revision: value.revision, byteSize: value.byteSize,
    createdAt: value.createdAt, updatedAt: value.updatedAt, hasThumbnail: value.hasThumbnail,
  };
}

async function request(owner: CloudRequestOwner, path: string, init: RequestInit = {}): Promise<Response> {
  requireCloudOwner(owner);
  const token = await abortable(owner.getToken(), owner.signal);
  requireCloudOwner(owner);
  if (!token) throw new Error('PROJECT_SIGN_IN_REQUIRED');
  const headers = new Headers(init.headers);
  headers.set('Authorization', 'Bearer ' + token);
  const response = await abortable(fetch(ROOT + path, {
    ...init, headers, signal: owner.signal, cache: 'no-store', redirect: 'error',
  }), owner.signal);
  requireCloudOwner(owner);
  if (!response.ok) {
    const failure: unknown = await abortable(response.json().catch(() => null), owner.signal);
    requireCloudOwner(owner);
    if (response.status === 409 && record(failure) && failure.code === 'PROJECT_QUOTA_EXCEEDED') {
      throw new Error('PROJECT_QUOTA_EXCEEDED');
    }
    if (response.status === 409 || response.status === 404) throw new Error('PROJECT_CONFLICT');
    if (response.status === 413) throw new Error('PROJECT_TOO_LARGE');
    if (response.status === 400) throw new Error('INVALID_PROJECT_BUNDLE');
    if (response.status === 401) throw new Error('PROJECT_SIGN_IN_REQUIRED');
    if (response.status === 429) throw new Error('PROJECT_RATE_LIMITED');
    throw new Error('PROJECT_REQUEST_FAILED');
  }
  return response;
}

export async function listCloudProjects(owner: CloudRequestOwner): Promise<CloudProject[]> {
  const response = await request(owner, '');
  const result: unknown = await abortable(response.json(), owner.signal);
  requireCloudOwner(owner);
  if (!record(result) || !Array.isArray(result.projects)) throw new Error('INVALID_PROJECT_RESPONSE');
  const projects = result.projects.map(parseCloudProject);
  if (new Set(projects.map(p => p.id)).size !== projects.length) throw new Error('INVALID_PROJECT_RESPONSE');
  return projects;
}

/** Keep the same ID, base revision and exact bytes for every uncertain retry.
 * Never fetch the latest revision and silently rebase a local save.
 */
export async function putCloudProject(owner: CloudRequestOwner, pending: PendingProjectSave): Promise<CloudProject> {
  if (!PROJECT_ID.test(pending.id) || !Number.isSafeInteger(pending.baseRevision) || pending.baseRevision < 0
    || pending.bytes.byteLength > MAX_PROJECT_BYTES) throw new Error('INVALID_PROJECT_BUNDLE');
  const response = await request(owner, '/' + pending.id, {
    method: 'PUT', headers: {
      'Content-Type': 'application/octet-stream',
      'X-Project-Revision': String(pending.baseRevision),
    },
    body: pending.bytes,
  });
  const result: unknown = await abortable(response.json(), owner.signal);
  requireCloudOwner(owner);
  if (!record(result) || typeof result.replayed !== 'boolean') throw new Error('INVALID_PROJECT_RESPONSE');
  const project = parseCloudProject(result.project);
  if (project.id !== pending.id || project.revision !== pending.baseRevision + 1
    || project.title !== pending.title || project.byteSize !== pending.bytes.byteLength) throw new Error('INVALID_PROJECT_RESPONSE');
  return project;
}

export async function readCloudProject(owner: CloudRequestOwner, project: CloudProject): Promise<Uint8Array<ArrayBuffer>> {
  const response = await request(owner, '/' + project.id + '/snapshot?revision=' + project.revision);
  if (response.headers.get('X-Project-Revision') !== String(project.revision)
    || response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/octet-stream'
    || !response.body) throw new Error('INVALID_PROJECT_RESPONSE');
  // Allocate at most the already validated metadata byte count; never trust
  // an arbitrary response body or content-length to grow memory unbounded.
  const bytes = new Uint8Array(project.byteSize);
  const reader = response.body.getReader();
  let offset = 0;
  try {
    for (;;) {
      const { value, done } = await abortable(reader.read(), owner.signal);
      requireCloudOwner(owner);
      if (done) break;
      if (offset + value.byteLength > bytes.byteLength) throw new Error('INVALID_PROJECT_RESPONSE');
      bytes.set(value, offset);
      offset += value.byteLength;
    }
    if (offset !== bytes.byteLength) throw new Error('INVALID_PROJECT_RESPONSE');
    return bytes;
  } finally {
    // Cancelling a pending read is safe even when the request was aborted.
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
