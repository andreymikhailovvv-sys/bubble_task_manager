import { BACKUP_PREFIX } from './storage-backup-config.js';

export const INCREMENTAL_PREFIX='bubble-backups/v2/';
export const BACKUP_EPOCH_DAYS=7;
export const INCREMENTAL_OBJECT_RETENTION_DAYS=23;
const DAY=86400000;
export type BackupIdentity={id:string;startedAt:Date;formatVersion:number};
export type BackupObjectIdentity={sourceKey:string;sha256:string;size:number};
export function backupManifestKey(run:BackupIdentity){
  if(run.formatVersion===1)return BACKUP_PREFIX+run.id+'/manifest.json';
  if(run.formatVersion===2)return INCREMENTAL_PREFIX+'manifests/'+run.id+'.json';
  throw new Error('Unsupported backup format');
}
export function backupObjectKey(run:BackupIdentity,item:BackupObjectIdentity){
  if(run.formatVersion===1)return BACKUP_PREFIX+run.id+'/objects/'+item.sourceKey;
  if(run.formatVersion!==2||!Number.isSafeInteger(item.size)||item.size<=0||!/^\w{64}$/.test(item.sha256)||!/^[a-f0-9]{64}$/.test(item.sha256))throw new Error('Invalid incremental backup identity');
  const epoch=Math.floor(run.startedAt.getTime()/(BACKUP_EPOCH_DAYS*DAY));
  if(!Number.isSafeInteger(epoch)||epoch<0)throw new Error('Invalid backup epoch');
  return INCREMENTAL_PREFIX+'objects/'+epoch+'/'+item.sha256+'-'+item.size;
}
