import { workS3Config, storageHash, type WorkS3Config } from './work-s3.js';
import { personalS3Configuration } from './personal-s3.js';

export const BACKUP_PREFIX = 'bubble-backups/v1/';
export const BACKUP_RETENTION_DAYS = 14;
export const backupFingerprint = (config: WorkS3Config) => storageHash(JSON.stringify([config.endpoint,config.bucket,config.region]));

export function storageBackupConfiguration(env: NodeJS.ProcessEnv = process.env) {
  const personal = personalS3Configuration(env).config;
  const work = workS3Config(env);
  const target = workS3Config({
    WORK_S3_ENDPOINT: env.BACKUP_S3_ENDPOINT,
    WORK_S3_BUCKET: env.BACKUP_S3_BUCKET,
    WORK_S3_REGION: env.BACKUP_S3_REGION,
    WORK_S3_ACCESS_KEY: env.BACKUP_S3_ACCESS_KEY,
    WORK_S3_SECRET_KEY: env.BACKUP_S3_SECRET_KEY
  });
  const enabled = env.STORAGE_BACKUP_ENABLED === 'true';
  const automatic = enabled && env.STORAGE_BACKUP_DAILY === 'true';
  let reason: string | null = null;
  if (!target || !personal || !work) reason = 'Не настроены источники или резервный бакет.';
  else if (target.bucket === work.bucket || target.accessKey === work.accessKey || target.accessKey === personal.accessKey ||
           target.secretKey === work.secretKey || target.secretKey === personal.secretKey)
    reason = 'Резервный бакет и ключи должны отличаться от рабочих.';
  else if (env.STORAGE_BACKUP_RETENTION_CONFIRMED !== 'true')
    reason = 'Подтвердите независимый приватный бакет и правило хранения 14 дней.';
  else if (!enabled) reason = 'Резервное копирование отключено.';
  return { config: reason || !target || !personal || !work ? null : { target, personal, work }, reason, enabled, automatic };
}
