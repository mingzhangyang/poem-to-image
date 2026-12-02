import { MAX_PROJECT_BYTES, MAX_PROJECT_THUMBNAIL_BYTES, PROJECT_ID } from '../cloudProjectBundle';
import { abortable } from './abortable';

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

export interface CloudProjectVersion extends CloudProject {
  isCurrent: boolean;
}

/** A historical open is an unbound local copy, never an update target. */
export type CloudOpenProject = CloudProject & { historical?: true };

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
    if (record(failure) && ((response.status === 429 && failure.code === 'PROJECT_SITE_DAILY_BUDGET')
      || (response.status === 503 && ['PROJECT_SITE_WRITE_PAUSED', 'PROJECT_SITE_STORAGE_BUDGET', 'PROJECT_SITE_BUDGET_UNAVAILABLE'].includes(String(failure.code))))) {
      throw new Error(String(failure.code));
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

export async function readCloudProject(owner: CloudRequestOwner, project: CloudOpenProject): Promise<Uint8Array<ArrayBuffer>> {
  const response = await request(owner, project.historical ? versionPath(project) + '/snapshot'
    : '/' + project.id + '/snapshot?revision=' + project.revision);
  if (response.headers.get('X-Project-Revision') !== String(project.revision)
    || response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/octet-stream'
    || !response.body) throw new Error('INVALID_PROJECT_RESPONSE');
  return readExactBytes(response, project.byteSize, owner);
}

/** Allocate at most a validated size; never trust an unbounded body. */
async function readExactBytes(response: Response, size: number, owner: CloudRequestOwner): Promise<Uint8Array<ArrayBuffer>> {
  if (!response.body) throw new Error('INVALID_PROJECT_RESPONSE');
  const bytes = new Uint8Array(size);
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

export interface CloudProjectUsage {
  tier: 'free' | 'creator';
  projectCount: number;
  projectLimit: number;
  usedBytes: number;
  byteLimit: number;
  reservedBytes: number;
  cleanupBytes: number;
}
function nonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
export function parseCloudProjectUsage(value: unknown): CloudProjectUsage {
  if (!record(value) || (value.tier !== 'free' && value.tier !== 'creator')
    || !nonNegativeInt(value.projectCount) || !nonNegativeInt(value.projectLimit) || value.projectLimit === 0
    || !nonNegativeInt(value.usedBytes) || !nonNegativeInt(value.byteLimit) || value.byteLimit === 0
    || !nonNegativeInt(value.reservedBytes) || !nonNegativeInt(value.cleanupBytes)) throw new Error('INVALID_PROJECT_RESPONSE');
  // Over-limit usage is valid after downgrade. Never clamp the actual counts.
  return {
    tier: value.tier, projectCount: value.projectCount, projectLimit: value.projectLimit,
    usedBytes: value.usedBytes, byteLimit: value.byteLimit,
    reservedBytes: value.reservedBytes, cleanupBytes: value.cleanupBytes,
  };
}
export async function getCloudProjectUsage(owner: CloudRequestOwner): Promise<CloudProjectUsage> {
  const response = await request(owner, '/usage');
  const result: unknown = await abortable(response.json(), owner.signal);
  requireCloudOwner(owner);
  if (!record(result)) throw new Error('INVALID_PROJECT_RESPONSE');
  return parseCloudProjectUsage(result.usage);
}

/** Private preview uses the authenticated revision-specific asset endpoint.
 * No public share URL, credential in an image URL, or full snapshot download.
 */
export async function readCloudThumbnail(owner: CloudRequestOwner, project: CloudProject, retainedVersion = false): Promise<Blob> {
  if (!project.hasThumbnail || !PROJECT_ID.test(project.id) || !Number.isSafeInteger(project.revision) || project.revision < 1) {
    throw new Error('INVALID_PROJECT_RESPONSE');
  }
  const response = await request(owner, retainedVersion ? versionPath(project) + '/assets/thumbnail'
    : '/' + project.id + '/assets/thumbnail?revision=' + project.revision);
  const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  const length = response.headers.get('Content-Length');
  const size = length && /^[1-9][0-9]*$/.test(length) ? Number(length) : 0;
  if (response.headers.get('X-Project-Revision') !== String(project.revision)
    || (type !== 'image/png' && type !== 'image/jpeg' && type !== 'image/webp')
    || !Number.isSafeInteger(size) || size < 16 || size > MAX_PROJECT_THUMBNAIL_BYTES) {
    void response.body?.cancel().catch(() => {});
    throw new Error('INVALID_PROJECT_RESPONSE');
  }
  const bytes = await readExactBytes(response, size, owner);
  requireCloudOwner(owner);
  return new Blob([bytes], { type });
}

export async function deleteCloudProject(owner: CloudRequestOwner, project: CloudProject): Promise<void> {
  if (!PROJECT_ID.test(project.id) || !Number.isSafeInteger(project.revision) || project.revision < 1) {
    throw new Error('INVALID_PROJECT_RESPONSE');
  }
  const response = await request(owner, '/' + project.id, {
    method: 'DELETE', headers: { 'X-Project-Revision': String(project.revision) },
  });
  const result: unknown = await abortable(response.json(), owner.signal);
  requireCloudOwner(owner);
  if (!record(result) || result.deleted !== true) throw new Error('INVALID_PROJECT_RESPONSE');
}

function versionPath(project: CloudProject): string {
  if (!PROJECT_ID.test(project.id) || !Number.isSafeInteger(project.revision) || project.revision < 1) {
    throw new Error('INVALID_PROJECT_RESPONSE');
  }
  return '/' + project.id + '/versions/' + project.revision;
}

export function parseCloudVersions(value: unknown, id: string): CloudProjectVersion[] {
  if (!PROJECT_ID.test(id) || !Array.isArray(value) || value.length < 1 || value.length > 5) {
    throw new Error('INVALID_PROJECT_RESPONSE');
  }
  const versions = value.map(item => {
    const project = parseCloudProject(item);
    if (!record(item) || typeof item.isCurrent !== 'boolean' || project.id !== id) {
      throw new Error('INVALID_PROJECT_RESPONSE');
    }
    return { ...project, isCurrent: item.isCurrent };
  });
  if (versions.some((v, i) => v.isCurrent !== (i === 0) || (i > 0 && v.revision >= versions[i - 1].revision))) {
    throw new Error('INVALID_PROJECT_RESPONSE');
  }
  return versions;
}

export async function listCloudVersions(owner: CloudRequestOwner, id: string): Promise<CloudProjectVersion[]> {
  if (!PROJECT_ID.test(id)) throw new Error('INVALID_PROJECT_RESPONSE');
  const response = await request(owner, '/' + id + '/versions');
  const result: unknown = await abortable(response.json(), owner.signal);
  requireCloudOwner(owner);
  if (!record(result)) throw new Error('INVALID_PROJECT_RESPONSE');
  return parseCloudVersions(result.versions, id);
}

function historyMutation(version: CloudProjectVersion, head: CloudProjectVersion) {
  if (!head.isCurrent || version.isCurrent || version.id !== head.id || version.revision >= head.revision) {
    throw new Error('INVALID_PROJECT_RESPONSE');
  }
  versionPath(head);
  return { 'X-Project-Revision': String(head.revision) };
}

export async function restoreCloudVersion(owner: CloudRequestOwner, version: CloudProjectVersion, head: CloudProjectVersion): Promise<CloudProject> {
  const response = await request(owner, versionPath(version) + '/restore', {
    method: 'POST', headers: historyMutation(version, head),
  });
  const result: unknown = await abortable(response.json(), owner.signal);
  requireCloudOwner(owner);
  if (!record(result) || typeof result.replayed !== 'boolean') throw new Error('INVALID_PROJECT_RESPONSE');
  const project = parseCloudProject(result.project);
  if (project.id !== head.id || project.revision !== head.revision + 1
    || project.title !== version.title || project.byteSize !== version.byteSize
    || project.hasThumbnail !== version.hasThumbnail) throw new Error('INVALID_PROJECT_RESPONSE');
  return project;
}

export async function deleteCloudVersion(owner: CloudRequestOwner, version: CloudProjectVersion, head: CloudProjectVersion): Promise<void> {
  const response = await request(owner, versionPath(version), {
    method: 'DELETE', headers: historyMutation(version, head),
  });
  const result: unknown = await abortable(response.json(), owner.signal);
  requireCloudOwner(owner);
  if (!record(result) || result.deleted !== true) throw new Error('INVALID_PROJECT_RESPONSE');
}
