import { randomUUID } from 'node:crypto';
import { workS3Config, workS3Request, readWorkS3File, storageHash, WORK_STORAGE_MAX_FILE, type WorkS3Config } from './work-s3.js';

export const PERSONAL_S3_PREFIX = 'personal/v1/';
export type PersonalFileKind = 'attachments' | 'ai-uploads' | 'ai-generated';
type PersonalObjectKind = PersonalFileKind | 'health';
const keyPattern = /^personal\/v1\/(attachments|ai-uploads|ai-generated|health)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const probeTimeoutMs = 8000;

export function personalS3Configuration(env: NodeJS.ProcessEnv = process.env) {
  const personal = workS3Config({
    WORK_S3_ENDPOINT: env.PERSONAL_S3_ENDPOINT,
    WORK_S3_BUCKET: env.PERSONAL_S3_BUCKET,
    WORK_S3_REGION: env.PERSONAL_S3_REGION,
    WORK_S3_ACCESS_KEY: env.PERSONAL_S3_ACCESS_KEY,
    WORK_S3_SECRET_KEY: env.PERSONAL_S3_SECRET_KEY
  });
  const work = workS3Config(env);
  if (!personal) return { config: null, status: 'not_configured' as const };
  if (!work || personal.endpoint !== work.endpoint || personal.bucket !== work.bucket || personal.region !== work.region)
    return { config: null, status: 'target_mismatch' as const };
  if (personal.accessKey === work.accessKey)
    return { config: null, status: 'shared_credentials' as const };
  return { config: personal, status: 'configured' as const };
}

export function personalObjectKey(kind: PersonalObjectKind) {
  return assertPersonalObjectKey(PERSONAL_S3_PREFIX + kind + '/' + randomUUID(), kind);
}
export function assertPersonalObjectKey(key: string, kind: PersonalObjectKind): string {
  if (!keyPattern.test(key) || !key.startsWith(PERSONAL_S3_PREFIX + kind + '/'))
    throw new Error('Invalid personal storage object key');
  return key;
}

function requirePersonalConfig(): WorkS3Config {
  const { config } = personalS3Configuration();
  if (!config) throw new Error('Personal S3 not configured for shared bucket');
  return config;
}

export async function putPersonalObject(kind: PersonalFileKind, key: string, bytes: Buffer) {
  assertPersonalObjectKey(key, kind);
  if (bytes.length < 1 || bytes.length > WORK_STORAGE_MAX_FILE) throw new Error('Invalid personal file size');
  const response = await workS3Request(requirePersonalConfig(), 'PUT', key, bytes);
  await response.body?.cancel().catch(() => {});
  return { objectKey: key, objectSha256: storageHash(bytes) };
}

export async function deletePersonalObject(kind: PersonalFileKind, key: string) {
  assertPersonalObjectKey(key, kind);
  const response = await workS3Request(requirePersonalConfig(), 'DELETE', key);
  await response.body?.cancel().catch(() => {});
}

// The next rollout stages can use this adapter without changing client payloads.
// No live attachment path calls it in foundation PR.
export async function readPersonalContent(kind: PersonalFileKind, file: {
  contentBase64: string | null; size: number; objectKey: string | null; objectSha256: string | null;
}): Promise<string> {
  if (file.objectKey === null) {
    if (!file.contentBase64 || Buffer.byteLength(file.contentBase64, 'base64') !== file.size)
      throw new Error('Invalid legacy file');
    return file.contentBase64;
  }
  assertPersonalObjectKey(file.objectKey, kind);
  if (!file.objectSha256 || !/^[0-9a-f]{64}$/.test(file.objectSha256))
    throw new Error('Invalid personal object checksum');
  try {
    const bytes = await readWorkS3File(requirePersonalConfig(), file.objectKey, file.size, file.objectSha256);
    return bytes.toString('base64');
  } catch (error) {
    // During legacy copy the verified original remains available. Never use a
    // mismatching backup or allow fallback during read-back verification (null).
    if (file.contentBase64) {
      const original = Buffer.from(file.contentBase64, 'base64');
      if (original.length === file.size && storageHash(original) === file.objectSha256) {
        console.warn('[personal-storage] using verified legacy copy after S3 read failure');
        return file.contentBase64;
      }
    }
    throw error;
  }
}

export type PersonalProbeResult = { ok: boolean; stage: 'configuration' | 'busy' | 'write' | 'read' | 'delete' | 'complete'; cleanupFailed: boolean; checkedAt: string };
let probeRunning = false;
export async function probePersonalS3(): Promise<PersonalProbeResult> {
  const result = (ok: boolean, stage: PersonalProbeResult['stage'], cleanupFailed = false): PersonalProbeResult =>
    ({ ok, stage, cleanupFailed, checkedAt: new Date().toISOString() });
  const { config } = personalS3Configuration();
  if (!config) return result(false, 'configuration');
  if (probeRunning) return result(false, 'busy');
  probeRunning = true;
  const key = personalObjectKey('health');
  const bytes = Buffer.from('Bubble personal S3 probe ' + randomUUID());
  let stage: PersonalProbeResult['stage'] = 'write';
  let cleanupFailed = false;
  try {
    try {
      const response = await workS3Request(config, 'PUT', key, bytes, probeTimeoutMs);
      await response.body?.cancel().catch(() => {});
      stage = 'read';
      await readWorkS3File(config, key, bytes.length, storageHash(bytes), probeTimeoutMs);
      stage = 'complete';
    } catch { /* Report only the stage, never provider errors or credentials. */ }
    finally {
      // Also try cleanup after an ambiguous PUT failure, only on the unique probe key.
      try {
        const response = await workS3Request(config, 'DELETE', key, undefined, probeTimeoutMs);
        await response.body?.cancel().catch(() => {});
      } catch { cleanupFailed = true; }
    }
    return result(stage === 'complete' && !cleanupFailed, stage === 'complete' && cleanupFailed ? 'delete' : stage, cleanupFailed);
  } finally { probeRunning = false; }
}
